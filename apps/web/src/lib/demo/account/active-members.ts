import type { TenantId } from '@clinks/domain/ids';
import type { Permission } from '@clinks/domain/modules';
import { roleGrants } from '@clinks/domain/permissions';
import type { TableReader } from '../../data/database.ts';

/** Resolve the eligible roles once per audience, always in the target workspace. */
export function activeMembers(db: TableReader, tenantId: TenantId, permission: Permission | null) {
	const roles = new Set(
		db
			.table('roles')
			.filter((role) => role.tenantId === tenantId && roleGrants(role, permission))
			.map((role) => role.id),
	);
	return db
		.table('memberships')
		.filter((member) => member.tenantId === tenantId && member.status === 'active' && roles.has(member.roleId));
}
