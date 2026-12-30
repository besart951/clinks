import type { Tx } from '@clinks/db/scope';
import type { DocumentStore, DocumentStores, StorageRow } from '../../services/ports/document-stores.ts';
import type { SecretBox } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import { ObjectStore } from './s3.ts';
import { assertPublicEndpoint, publicAgent, type ResolveHost } from '../../endpoint-guard.ts';

interface StoreOptions {
	objects?: DocumentStore;
	config: { STORAGE_ALLOW_INTERNAL?: boolean };
	resolveHost?: ResolveHost;
	secrets: Pick<SecretBox, 'open'>;
}

export function withDocumentStores<T extends StoreOptions>(options: T) {
	const { objects, ...services } = options;
	return {
		...services,
		stores: new TenantStores({
			objects,
			config: options.config,
			resolveHost: options.resolveHost,
			secrets: options.secrets,
		}),
	};
}

/**
 * Picks the bucket for a tenant: its own active bucket, or CLinks storage. Rows never change their
 * connection after saving, so an opened client is cached by row id.
 */
export class TenantStores implements DocumentStores {
	readonly platform: DocumentStore | undefined;
	readonly #services: StoreOptions;
	readonly #cache = new Map<string, Promise<DocumentStore>>();

	constructor(services: StoreOptions) {
		this.#services = services;
		this.platform = services.objects;
	}

	/** Where new versions go: the tenant's active bucket, or CLinks storage (null id). */
	async active(tx: Tx, tenantId: string): Promise<{ store: DocumentStore | undefined; storageId: string | null }> {
		const row = await tx
			.selectFrom('auth.storageConfigs')
			.selectAll()
			.where('tenantId', '=', tenantId)
			.where('active', '=', true)
			.executeTakeFirst();
		return row ? { store: await this.open(row), storageId: row.id } : { store: this.platform, storageId: null };
	}

	/** Where an existing version lives. */
	async of(tx: Tx, storageId: string | null): Promise<DocumentStore | undefined> {
		if (storageId === null) return this.platform;
		const row = await tx.selectFrom('auth.storageConfigs').selectAll().where('id', '=', storageId).executeTakeFirst();
		if (!row) throw new ApiError(404, 'error.ws.not_found');
		return this.open(row);
	}

	async open(row: StorageRow): Promise<DocumentStore> {
		const cached = this.#cache.get(row.id);
		if (cached) {
			this.#cache.delete(row.id);
			this.#cache.set(row.id, cached);
			return cached;
		}
		const first = this.#cache.keys().next();
		if (this.#cache.size >= 128 && !first.done) this.#cache.delete(first.value);
		const opening = this.#connect(row);
		this.#cache.set(row.id, opening);
		try {
			return await opening;
		} catch (error) {
			if (this.#cache.get(row.id) === opening) this.#cache.delete(row.id);
			throw error;
		}
	}

	async #connect(row: StorageRow) {
		// Checked again before use: the host's addresses may have changed since it was saved.
		const allowInternal = this.#services.config.STORAGE_ALLOW_INTERNAL === true;
		await assertPublicEndpoint(row.endpoint, allowInternal, this.#services.resolveHost);
		let secretAccessKey: string;
		try {
			secretAccessKey = await this.#services.secrets.open(row.secretCiphertext, row.tenantId);
		} catch {
			// The encryption key changed (or is ephemeral in development): the secret has to be entered again.
			throw new ApiError(503, 'error.ws.storage_secret');
		}
		return new ObjectStore({
			bucket: row.bucket,
			endpoint: row.endpoint,
			region: row.region,
			pathStyle: row.pathStyle,
			credentials: { accessKeyId: row.accessKeyId, secretAccessKey },
			httpsAgent: allowInternal ? undefined : publicAgent(),
		});
	}
}
