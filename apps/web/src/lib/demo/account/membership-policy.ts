import { type RoleId, type TenantId } from '@clinks/domain/ids';
import { coversRole } from '@clinks/domain/permissions';
import { roleAvailable } from '@clinks/domain/products';
import type { Membership } from '@clinks/domain/tenancy';
import { roleFor, type Caller } from '../../data/account.ts';
import { ApiError } from '../../data/api-error.ts';
import type { TableReader } from '../../data/database.ts';

export function membershipPolicy(db: TableReader, caller: Pick<Caller, 'localize' | 'userId'>) {
	const localize = (key: string) => caller.localize(key);
	function assertManageable(tenantId: TenantId, target: RoleId | Parameters<typeof coversRole>[1]) {
		const role =
			typeof target === 'string'
				? db.table('roles').find((row) => row.tenantId === tenantId && row.id === target)
				: target;
		if (!role) throw new ApiError('not_found', localize('error.role_not_found'));
		if (!coversRole(roleFor(db, caller.userId(), tenantId), role))
			throw new ApiError('forbidden', localize('error.forbidden'), {}, 'error.forbidden');
	}

	/** A template role cannot be given to anyone while its product is not booked. */
	function assertRoleAvailable(tenantId: TenantId, roleId: RoleId) {
		const role = db.table('roles').find((row) => row.id === roleId && row.tenantId === tenantId);
		const tenant = db.table('tenants').find((row) => row.id === tenantId);
		if (!role || !tenant) throw new ApiError('not_found', localize('error.role_not_found'));
		if (!roleAvailable(role, tenant)) throw new ApiError('validation', localize('error.ws.role_unavailable'));
	}

	/** Mirrors the server rule: the last active administrator cannot be demoted or deactivated. */
	function protectFinalAdministrator(tenantId: TenantId, current: Membership, next: Membership) {
		const roles = db.table('roles').filter((row) => row.tenantId === tenantId);
		const isAdministrator = (membership: Membership) =>
			membership.status === 'active' && roles.find((role) => role.id === membership.roleId)?.kind === 'administrator';
		if (!isAdministrator(current) || isAdministrator(next)) return;
		const others = db
			.table('memberships')
			.filter((row) => row.tenantId === tenantId && row.id !== current.id && isAdministrator(row));
		if (others.length === 0) throw new ApiError('validation', localize('error.ws.last_administrator'));
	}

	return { protectFinalAdministrator, assertRoleAvailable, assertManageable };
}
export type MembershipPolicy = ReturnType<typeof membershipPolicy>;
