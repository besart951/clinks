import { roleSchema } from '@clinks/contracts/forms/team';
import { type RoleId } from '@clinks/domain/ids';
import { templateFor } from '@clinks/domain/products';
import type { Role } from '@clinks/domain/tenancy';
import { ApiError } from '../../data/api-error.ts';
import { validationError } from '../../data/repository.ts';
import type { RoleInput, RoleOperations } from '../../data/account.ts';
import type { TableTransaction } from '../../data/database.ts';
import type { AccountAccess } from './access.ts';
import type { MembershipPolicy } from './membership-policy.ts';
import type { RoleTemplates } from './role-templates.ts';

type Dependencies = { db: TableTransaction } & Pick<AccountAccess, 'localize' | 'authorize' | 'audit'> &
	Pick<MembershipPolicy, 'assertManageable'> &
	Pick<RoleTemplates, 'insertRole'>;

export function demoRoles({
	db,
	audit,
	assertManageable,
	authorize,
	insertRole,
	localize,
}: Dependencies): RoleOperations {
	return {
		saveRole(role: RoleInput): Promise<Role> {
			return db.request(() => {
				const tenantId = authorize('roles.manage');
				const error = validationError(roleSchema, role, (key) => localize(key));
				if (error) throw error;
				assertManageable(tenantId, { kind: 'custom', permissions: role.permissions });
				if (!role.id) {
					const created = insertRole(tenantId, role.name.trim(), 'custom', role.permissions);
					audit(tenantId, 'role.created', 'role', created.id, created.name);
					return created;
				}
				const current = db.table('roles').find((row) => row.id === role.id && row.tenantId === tenantId);
				if (!current) throw new ApiError('not_found', localize('error.role_not_found'));
				assertManageable(tenantId, current);
				if (current.kind !== 'custom') throw new ApiError('validation', localize('error.ws.protected_role'));
				const next = {
					...current,
					name: role.name.trim(),
					permissions: role.permissions,
					revision: current.revision + 1,
				};
				db.replace(
					'roles',
					db.table('roles').map((row) => (row.id === role.id ? next : row)),
				);
				audit(tenantId, 'role.updated', 'role', next.id, next.name);
				return next;
			}, ['roles', 'audit']);
		},

		/** A template role goes back to the rights of its template; its name and members stay. */
		resetRole(id: RoleId): Promise<Role> {
			return db.request(() => {
				const tenantId = authorize('roles.manage');
				const current = db.table('roles').find((row) => row.id === id && row.tenantId === tenantId);
				const template = templateFor(current?.template);
				if (!current || !template) throw new ApiError('not_found', localize('error.role_not_found'));
				assertManageable(tenantId, current);
				assertManageable(tenantId, { kind: 'custom', permissions: template.permissions });
				const next = { ...current, permissions: [...template.permissions], revision: current.revision + 1 };
				db.replace(
					'roles',
					db.table('roles').map((row) => (row.id === id ? next : row)),
				);
				audit(tenantId, 'role.reset', 'role', id, next.name);
				return next;
			}, ['roles', 'audit']);
		},

		deleteRole(id: RoleId): Promise<void> {
			return db.request(() => {
				const tenantId = authorize('roles.manage');
				const role = db.table('roles').find((row) => row.id === id && row.tenantId === tenantId);
				if (!role) throw new ApiError('not_found', localize('error.role_not_found'));
				if (role.kind !== 'custom') throw new ApiError('validation', localize('error.ws.protected_role'));
				assertManageable(tenantId, role);
				if (
					db.table('memberships').some((row) => row.roleId === id) ||
					db.table('invitations').some((row) => row.roleId === id)
				) {
					throw new ApiError('validation', localize('error.ws.role_in_use'));
				}
				db.replace(
					'roles',
					db.table('roles').filter((row) => row.id !== id),
				);
				audit(tenantId, 'role.deleted', 'role', id, role.name);
			}, ['roles', 'audit']);
		},
	};
}
