import type { Permission } from '@clinks/domain/modules';
import type { Tenant } from '@clinks/domain/tenancy';
import type { TenantChanges } from '../../data/account.ts';
import { exportTenantRows } from '../../data/account/reads.ts';
import { ApiError } from '../../data/api-error.ts';
import type { TableTransaction } from '../../data/database.ts';
import { type WorkspaceCache } from '../../data/database.ts';
import type { AccountAccess } from './access.ts';
import type { RoleTemplates } from './role-templates.ts';
import type { UserRows } from './users.ts';

type Dependencies = { db: TableTransaction & Pick<WorkspaceCache, 'export'> } & Pick<
	AccountAccess,
	'localize' | 'requireUser' | 'authorize' | 'audit'
> &
	Pick<UserRows, 'findUser'> &
	Pick<RoleTemplates, 'addTemplates'>;

export function demoTenants({ db, addTemplates, audit, authorize, findUser, localize, requireUser }: Dependencies) {
	function mutateTenant(permission: Permission, action: string, changes: Partial<Tenant>): Tenant {
		const tenantId = authorize(permission);
		const tenant = db.table('tenants').find((row) => row.id === tenantId);
		if (!tenant) throw new ApiError('not_found', localize('error.tenant_not_found'));
		const next = {
			...tenant,
			...changes,
			id: tenant.id,
			revision: tenant.revision + 1,
			updatedAt: new Date().toISOString(),
		};
		db.replace(
			'tenants',
			db.table('tenants').map((row) => (row.id === tenantId ? next : row)),
		);
		addTemplates(next);
		audit(tenantId, action, 'tenant', tenantId, next.name);
		return next;
	}

	return {
		updateTenant(changes: TenantChanges): Promise<Tenant> {
			return db.request(() => {
				// As the API: who requires a second factor of everyone has one themselves.
				if (changes.requireTwoFactor && !findUser(requireUser()).twoFactorEnabled)
					throw new ApiError('conflict', localize('error.two_factor_needed_first'));
				return mutateTenant('settings.manage', 'tenant.updated', changes);
			}, ['tenants', 'audit', 'roles']);
		},

		exportTenantData(): Promise<{ [table: string]: unknown[] }> {
			return db.request(() => exportTenantRows(db, authorize('settings.manage')));
		},

		mutateTenant,
	};
}
