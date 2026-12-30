import { storageSettingsSchema } from '@clinks/contracts/forms/documents';
import { inScope, type Tx } from '@clinks/db/scope';
import type { ModuleKey } from '@clinks/domain/modules';
import {
	dataLocation,
	needsLocationConsent,
	type StorageCheck,
	type StorageSettingsInput,
	type StorageSettingsView,
} from '@clinks/domain/storage';
import type { ProductTranslationKey } from '@clinks/i18n-types';
import { uuid } from '../../crypto.ts';
import { assertPublicEndpoint } from '../../endpoint-guard.ts';
import { ApiError, forbidden } from '../../errors.ts';
import { enforceRateLimit } from '../../rate-limit.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services, WithConfig, WithSecrets } from '../context.ts';
import { requirePermission } from '../permissions.ts';
import type { StorageRow } from '../ports/document-stores.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'limiter' | 'stores' | 'resolveHost'> &
	WithConfig<'STORAGE_ALLOW_INTERNAL' | 'WEB_ORIGIN'> &
	WithSecrets<'seal'>;

function view(row: StorageRow): StorageSettingsView {
	return {
		id: row.id as StorageSettingsView['id'],
		tenantId: row.tenantId as StorageSettingsView['tenantId'],
		revision: 1,
		createdAt: new Date(row.createdAt).toISOString(),
		updatedAt: new Date(row.updatedAt).toISOString(),
		provider: row.provider,
		endpoint: row.endpoint,
		region: row.region,
		bucket: row.bucket,
		accessKeyId: row.accessKeyId,
		pathStyle: row.pathStyle,
		locationAcknowledgedAt: row.locationAcknowledgedAt ? new Date(row.locationAcknowledgedAt).toISOString() : null,
		lastCheck: row.lastCheckAt ? { at: new Date(row.lastCheckAt).toISOString(), ok: row.lastCheckOk === true } : null,
		secretHint: row.secretHint,
	};
}

/** A tenant's document storage: read, change (secrets stay encrypted, write-only) and check the connection. */
export class StorageService {
	readonly #services: Dependencies;

	constructor(services: Dependencies) {
		this.#services = services;
	}

	#tenant<T>(claims: AccessClaims, work: (tx: Tx, tenantId: string) => Promise<T>) {
		const tenantId = claims.tenant_id;
		if (!tenantId) throw forbidden();
		return inScope(this.#services.db, { tenantId, userId: claims.sub }, async (tx) => {
			await requirePermission(tx, tenantId, claims.sub, 'settings.manage');
			return work(tx, tenantId);
		});
	}

	#active(tx: Tx, tenantId: string) {
		return tx
			.selectFrom('auth.storageConfigs')
			.selectAll()
			.where('tenantId', '=', tenantId)
			.where('active', '=', true)
			.executeTakeFirst();
	}

	get(claims: AccessClaims): Promise<StorageSettingsView | null> {
		return this.#tenant(claims, async (tx, tenantId) => {
			const row = await this.#active(tx, tenantId);
			return row ? view(row) : null;
		});
	}

	/** Saving adds a new row: versions already stored keep pointing at the bucket they were written to. */
	save(
		claims: AccessClaims,
		input: StorageSettingsInput,
		caller: Caller | null = null,
	): Promise<StorageSettingsView | null> {
		const now = this.#services.now();
		return this.#tenant(claims, async (tx, tenantId) => {
			const tenant = await tx
				.selectFrom('tenants')
				.select('enabledModules')
				.where('id', '=', tenantId)
				.forUpdate()
				.executeTakeFirstOrThrow();
			const current = await this.#active(tx, tenantId);
			const deactivate = () =>
				tx
					.updateTable('auth.storageConfigs')
					.set({ active: false, updatedAt: now })
					.where('tenantId', '=', tenantId)
					.where('active', '=', true)
					.execute();
			const record = () =>
				audit(tx, { tenantId, actorId: claims.sub, action: 'tenant.storage_changed', target: tenantId }, caller);
			if (input.provider === 'clinks') {
				await deactivate();
				await record();
				return null;
			}
			// A stored secret belongs to one access key on one provider; anything else needs the secret again.
			const keepsSecret =
				current !== undefined &&
				current.provider === input.provider &&
				current.accessKeyId === input.accessKeyId.trim();
			const consent = needsLocationConsent(
				dataLocation(input.provider, input.endpoint),
				tenant.enabledModules as ModuleKey[],
			);
			const allowInternal = this.#services.config.STORAGE_ALLOW_INTERNAL === true;
			const checked = storageSettingsSchema({
				requireSecret: !keepsSecret,
				requireAcknowledgement: consent,
				allowHttp: allowInternal,
			}).safeParse(input);
			if (!checked.success) {
				const fields: { [field: string]: ProductTranslationKey } = {};
				for (const issue of checked.error.issues)
					fields[issue.path.join('.') || 'body'] ??= (
						issue.message.startsWith('error.') ? issue.message : 'error.ws.required'
					) as ProductTranslationKey;
				throw new ApiError(400, 'error.validation', fields);
			}
			await enforceRateLimit(this.#services.limiter, `storage-save:${tenantId}`, 30);
			await assertPublicEndpoint(input.endpoint.trim(), allowInternal, this.#services.resolveHost);
			const secret = input.secretAccessKey
				? {
						secretCiphertext: await this.#services.secrets.seal(input.secretAccessKey, tenantId),
						secretHint: input.secretAccessKey.slice(-4),
					}
				: { secretCiphertext: current!.secretCiphertext, secretHint: current!.secretHint };
			await deactivate();
			const row = await tx
				.insertInto('auth.storageConfigs')
				.values({
					id: uuid(),
					tenantId,
					provider: input.provider,
					endpoint: input.endpoint.trim().replace(/\/$/u, ''),
					region: input.region.trim(),
					bucket: input.bucket.trim(),
					accessKeyId: input.accessKeyId.trim(),
					...secret,
					pathStyle: input.pathStyle,
					locationAcknowledgedAt: consent ? (current?.locationAcknowledgedAt ?? now) : null,
					createdBy: claims.sub,
				})
				.returningAll()
				.executeTakeFirstOrThrow();
			await record();
			return view(row);
		});
	}

	/** Writes, reads and removes a probe object in the active bucket outside any DB transaction and records the outcome. */
	async test(claims: AccessClaims): Promise<StorageCheck> {
		const row = await this.#tenant(claims, async (tx, tenantId) => {
			await enforceRateLimit(this.#services.limiter, `storage-probe:${tenantId}`, 15);
			return this.#active(tx, tenantId);
		});
		const at = this.#services.now();
		if (!row) {
			const problems = this.#services.stores.platform
				? await this.#services.stores.platform.check(this.#services.config.WEB_ORIGIN)
				: (['unreachable'] as const);
			return { at: at.toISOString(), ok: problems.length === 0, problems: [...problems] };
		}
		let problems: StorageCheck['problems'];
		try {
			problems = await (await this.#services.stores.open(row)).check(this.#services.config.WEB_ORIGIN);
		} catch (error) {
			if (!(error instanceof ApiError)) throw error;
			problems = [error.key === 'error.ws.storage_secret' ? 'secret' : 'unreachable'];
		}
		await this.#tenant(claims, async (tx) => {
			await tx
				.updateTable('auth.storageConfigs')
				.set({ lastCheckAt: at, lastCheckOk: problems.length === 0 })
				.where('id', '=', row.id)
				.execute();
		});
		return { at: at.toISOString(), ok: problems.length === 0, problems };
	}
}
