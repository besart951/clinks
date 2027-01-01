import type {
	PlatformTenantEntitlementsUpdate,
	PlatformTenantOverview,
	TenantDto,
} from '@clinks/contracts/account/tenant';
import { inScope, type Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { ApiError, forbidden } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services } from '../context.ts';
import { tenantDto } from './directory.ts';
import { addRoleTemplates } from './role-templates.ts';

type Dependencies = Pick<Services, 'db' | 'now'>;

interface CountRow {
	tenant_id: string;
	members: number;
	contacts: number;
	invoices: number;
}

async function requireSuperAdministrator(tx: Tx, userId: string): Promise<void> {
	const user = await tx.selectFrom('users').select('globalRole').where('id', '=', userId).executeTakeFirst();
	if (user?.globalRole !== 'super_administrator') throw forbidden();
}

/** Platform backoffice for super administrators: tenant metadata, usage counts, and entitlements. */
export class PlatformTenants {
	readonly #services: Dependencies;

	constructor(services: Dependencies) {
		this.#services = services;
	}

	list(claims: AccessClaims): Promise<PlatformTenantOverview[]> {
		return inScope(this.#services.db, { tenantId: null, userId: claims.sub }, async (tx) => {
			await requireSuperAdministrator(tx, claims.sub);
			const tenants = await tx.selectFrom('tenants').selectAll().orderBy('createdAt').execute();
			const countsResult = await sql<CountRow>`SELECT * FROM public.platform_tenant_counts()`.execute(tx);
			const counts = new Map(countsResult.rows.map((row) => [row.tenant_id, row]));
			return tenants.map((tenant) => {
				const stat = counts.get(tenant.id);
				return {
					tenant: tenantDto(tenant),
					members: stat?.members ?? 0,
					contacts: stat?.contacts ?? 0,
					invoices: stat?.invoices ?? 0,
				};
			});
		});
	}

	async updateEntitlements(
		claims: AccessClaims,
		tenantId: string,
		input: PlatformTenantEntitlementsUpdate,
		caller: Caller | null = null,
	): Promise<TenantDto> {
		await inScope(this.#services.db, { tenantId: null, userId: claims.sub }, async (tx) => {
			await requireSuperAdministrator(tx, claims.sub);
		});
		return inScope(this.#services.db, { tenantId, userId: claims.sub }, async (tx) => {
			await requireSuperAdministrator(tx, claims.sub);
			const current = await tx
				.selectFrom('tenants')
				.selectAll()
				.where('id', '=', tenantId)
				.forUpdate()
				.executeTakeFirst();
			if (!current) throw new ApiError(404, 'error.tenant_not_found');

			const patch: {
				billingExempt?: boolean;
				billingNote?: string;
				plan?: string;
				enabledModules?: string[];
				trialEndsAt?: Date | null;
				featureFlags?: string[];
			} = {};
			if (input.billingExempt !== undefined) patch.billingExempt = input.billingExempt;
			if (input.billingNote !== undefined) patch.billingNote = input.billingNote;
			if (input.plan !== undefined) patch.plan = input.plan;
			if (input.enabledModules !== undefined) patch.enabledModules = [...new Set(input.enabledModules)];
			if (input.trialEndsAt !== undefined) patch.trialEndsAt = input.trialEndsAt ? new Date(input.trialEndsAt) : null;
			if (input.featureFlags !== undefined) patch.featureFlags = [...new Set(input.featureFlags)];

			const updated = await tx
				.updateTable('tenants')
				.set((eb) => ({
					...patch,
					revision: eb('revision', '+', 1),
					updatedAt: this.#services.now(),
				}))
				.where('id', '=', tenantId)
				.returningAll()
				.executeTakeFirstOrThrow();

			if (input.plan !== undefined || input.enabledModules !== undefined) {
				await addRoleTemplates(tx, tenantId);
			}
			await audit(
				tx,
				{
					tenantId,
					actorId: claims.sub,
					action: 'platform.tenant_entitlements_updated',
					target: tenantId,
					meta: {
						billingExempt: updated.billingExempt,
						plan: updated.plan,
					},
				},
				caller,
			);
			return tenantDto(updated);
		});
	}
}
