import type { MeResponse } from '@clinks/contracts/account/me';
import type { MembershipId, RoleId, TenantId, UserId } from '@clinks/domain/ids';
import type { Permission, PlanCode } from '@clinks/domain/modules';
import type { Membership, Role, Tenant, User } from '@clinks/domain/tenancy';
import { type WorkspaceCache, type Snapshot } from '../data/database.ts';

/** The API's account as rows of the local database, keeping local-only fields (logo, address, …). */
export function localRows(db: Pick<WorkspaceCache, 'table'>, me: MeResponse): Partial<Snapshot> {
	const now = new Date().toISOString();
	const stamps = (existing: { revision: number; createdAt: string } | undefined) => ({
		revision: (existing?.revision ?? 0) + 1,
		createdAt: existing?.createdAt ?? now,
		updatedAt: now,
	});
	const localUser = db.table('users').find((row) => row.id === me.user.id);
	const user: User = {
		password: '',
		...localUser,
		...me.user,
		id: me.user.id as UserId,
		...stamps(localUser),
	};
	const tenants = me.tenants.map((tenant): Tenant => {
		const local = db.table('tenants').find((row) => row.id === tenant.id);
		return {
			cancelledAt: null,
			paymentMethod: null,
			...local,
			...tenant,
			id: tenant.id as TenantId,
			plan: tenant.plan as PlanCode,
			...stamps(local),
		};
	});
	const roles = me.roles.map((role): Role => ({
		...role,
		id: role.id as RoleId,
		tenantId: role.tenantId as TenantId,
		permissions: role.permissions as Permission[],
		...stamps(db.table('roles').find((row) => row.id === role.id)),
	}));
	const memberships = me.memberships.map((membership): Membership => ({
		...membership,
		id: membership.id as MembershipId,
		tenantId: membership.tenantId as TenantId,
		userId: membership.userId as UserId,
		roleId: membership.roleId as RoleId,
		...stamps(db.table('memberships').find((row) => row.id === membership.id)),
	}));
	return { users: [user], tenants, roles, memberships };
}
