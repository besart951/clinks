import { memberUser } from './users.ts';
import type { TenantId } from '@clinks/domain/ids';
import type { Tenant } from '@clinks/domain/tenancy';
import type { TableTransaction } from '../../data/database.ts';
import { ApiError } from '../../data/api-error.ts';
import type {
	Caller,
	Member,
	PlatformBackoffice,
	PlatformEntitlementChanges,
	TenantOverview,
} from '../../data/account.ts';

export function demoPlatform(
	db: TableTransaction,
	requireSuperAdministrator: () => void,
	localize: Caller['localize'],
): PlatformBackoffice {
	return {
		tenants(): Promise<TenantOverview[]> {
			return db.request(() => {
				requireSuperAdministrator();
				return db.table('tenants').map((tenant) => ({
					tenant,
					members: db.table('memberships').filter((row) => row.tenantId === tenant.id && row.status === 'active')
						.length,
					contacts: db.table('parties').filter((row) => row.tenantId === tenant.id).length,
					invoices: db.table('invoices').filter((row) => row.tenantId === tenant.id).length,
				}));
			});
		},

		members(tenantId: TenantId): Promise<Member[]> {
			return db.request(() => {
				requireSuperAdministrator();
				return db
					.table('memberships')
					.filter((row) => row.tenantId === tenantId && row.status === 'active')
					.flatMap((membership) => {
						const user = db.table('users').find((row) => row.id === membership.userId);
						const role = db.table('roles').find((row) => row.id === membership.roleId && row.tenantId === tenantId);
						return user && role ? [{ membership, user: memberUser(user), role, access: null }] : [];
					});
			});
		},

		setFeatureFlag(tenantId: TenantId, flag: string, enabled: boolean): Promise<Tenant> {
			return db.request(() => {
				requireSuperAdministrator();
				const tenant = db.table('tenants').find((row) => row.id === tenantId);
				if (!tenant) throw new ApiError('not_found', localize('error.tenant_not_found'));
				const flags = new Set(tenant.featureFlags);
				if (enabled) flags.add(flag);
				else flags.delete(flag);
				const next = { ...tenant, featureFlags: [...flags], revision: tenant.revision + 1 };
				db.replace(
					'tenants',
					db.table('tenants').map((row) => (row.id === tenantId ? next : row)),
				);
				return next;
			}, ['tenants']);
		},

		updateEntitlements(tenantId: TenantId, changes: PlatformEntitlementChanges): Promise<Tenant> {
			return db.request(() => {
				requireSuperAdministrator();
				const tenant = db.table('tenants').find((row) => row.id === tenantId);
				if (!tenant) throw new ApiError('not_found', localize('error.tenant_not_found'));
				const next: Tenant = {
					...tenant,
					...(changes.billingExempt !== undefined ? { billingExempt: changes.billingExempt } : {}),
					...(changes.billingNote !== undefined ? { billingNote: changes.billingNote } : {}),
					...(changes.plan !== undefined ? { plan: changes.plan } : {}),
					...(changes.enabledModules !== undefined ? { enabledModules: [...new Set(changes.enabledModules)] } : {}),
					...(changes.trialEndsAt !== undefined ? { trialEndsAt: changes.trialEndsAt } : {}),
					...(changes.featureFlags !== undefined ? { featureFlags: [...new Set(changes.featureFlags)] } : {}),
					revision: tenant.revision + 1,
				};
				db.replace(
					'tenants',
					db.table('tenants').map((row) => (row.id === tenantId ? next : row)),
				);
				return next;
			}, ['tenants']);
		},
	};
}
