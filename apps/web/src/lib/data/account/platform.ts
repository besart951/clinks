import type { TenantId } from '@clinks/domain/ids';
import type { Tenant } from '@clinks/domain/tenancy';
import type {
	PlatformBackoffice,
	PlatformCreatedTenant,
	PlatformCreateTenantInput,
	PlatformEntitlementChanges,
	TenantOverview,
} from '../account.ts';
import type { AccountConnection } from './connection.ts';

export function remotePlatform({ db, caller, client, refreshAccount }: AccountConnection): PlatformBackoffice {
	async function save(tenantId: TenantId, changes: PlatformEntitlementChanges): Promise<Tenant> {
		const updated = await client.request<Tenant>('PATCH', `/platform/tenants/${tenantId}/entitlements`, changes);
		// Never store a foreign tenant inside the active workspace cache.
		if (caller.tenantId() === tenantId) await refreshAccount();
		else db.touch('tenants');
		return updated;
	}

	return {
		tenants: () => client.request<TenantOverview[]>('GET', '/platform/tenants'),
		async setFeatureFlag(tenantId: TenantId, flag: string, enabled: boolean): Promise<Tenant> {
			const list = await client.request<TenantOverview[]>('GET', '/platform/tenants');
			const current = list.find((row) => row.tenant.id === tenantId)?.tenant;
			const flags = new Set(current?.featureFlags ?? []);
			if (enabled) flags.add(flag);
			else flags.delete(flag);
			return save(tenantId, { featureFlags: [...flags] });
		},
		updateEntitlements: (tenantId: TenantId, changes: PlatformEntitlementChanges) => save(tenantId, changes),
		async createTenant(input: PlatformCreateTenantInput): Promise<PlatformCreatedTenant> {
			const created = await client.request<PlatformCreatedTenant>('POST', '/platform/tenants', input);
			db.touch('tenants');
			return created;
		},
	};
}
