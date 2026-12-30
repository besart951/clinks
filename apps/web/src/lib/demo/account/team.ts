import { type MembershipId, type TenantId, type UserId } from '@clinks/domain/ids';
import { roleGrants } from '@clinks/domain/permissions';
import type { Invitation, Membership, Role } from '@clinks/domain/tenancy';
import type { TeamOperations } from '../../data/account.ts';
import { roleFor, type Caller, type Member, type MemberAccess, type MemberChanges } from '../../data/account.ts';
import { ApiError } from '../../data/api-error.ts';
import type { TableTransaction } from '../../data/database.ts';
import type { AccountAccess } from './access.ts';
import type { MembershipPolicy } from './membership-policy.ts';
import { memberUser } from './users.ts';
type Dependencies = { db: TableTransaction; caller: Pick<Caller, 'userId'> } & Pick<
	AccountAccess,
	'localize' | 'requireTenant' | 'authorize' | 'audit'
> &
	MembershipPolicy;

export function demoTeam({
	db,
	assertRoleAvailable,
	assertManageable,
	audit,
	authorize,
	localize,
	protectFinalAdministrator,
	requireTenant,
	caller,
}: Dependencies): TeamOperations {
	function memberAccess(userId: UserId): MemberAccess {
		const sessions = db.table('sessions').filter((row) => row.userId === userId);
		const last =
			sessions
				.map((row) => row.lastActiveAt)
				.sort()
				.at(-1) ?? null;
		return { lastActiveAt: last, devices: sessions.filter((row) => !row.endedAt).length };
	}

	function signOut(userId: UserId) {
		db.replace(
			'sessions',
			db
				.table('sessions')
				.map((row) => (row.userId === userId && !row.endedAt ? { ...row, endedAt: new Date().toISOString() } : row)),
		);
	}

	/** Future Spitex visits of someone who leaves go back to the open visits, to be planned again. */
	function releaseFutureVisits(tenantId: TenantId, userId: UserId) {
		const now = new Date().toISOString();
		const reopened = new Set<string>();
		for (const visit of db.table('appointments')) {
			if (visit.tenantId !== tenantId || visit.assigneeId !== userId || visit.kind !== 'spitex' || visit.start < now)
				continue;
			visit.assigneeId = null;
			visit.updatedAt = now;
			visit.revision++;
			if (visit.reserveState === 'confirmed') {
				visit.reserveState = 'open';
				reopened.add(visit.id);
			}
		}
		for (const reserve of db.table('visitReserves')) {
			if (reserve.tenantId !== tenantId || !reopened.has(reserve.id)) continue;
			const previous = reserve.candidates.find((c) => c.userId === userId && c.status === 'confirmed');
			if (previous) previous.status = 'declined';
		}
	}

	function memberLabel(userId: UserId) {
		const user = db.table('users').find((row) => row.id === userId);
		return user ? `${user.firstName} ${user.lastName}` : '';
	}

	return {
		members(): Promise<{ members: Member[]; invitations: Invitation[]; roles: Role[] }> {
			return db.request(() => {
				const tenantId = requireTenant();
				const roles = db.table('roles').filter((row) => row.tenantId === tenantId);
				const manages = roleGrants(roleFor(db, caller.userId(), tenantId), 'team.manage');
				const members = db
					.table('memberships')
					.filter((row) => row.tenantId === tenantId)
					.flatMap((membership) => {
						const user = db.table('users').find((row) => row.id === membership.userId);
						const role = roles.find((row) => row.id === membership.roleId);
						const access = manages ? memberAccess(membership.userId) : null;
						return user && role ? [{ membership, user: memberUser(user), role, access }] : [];
					});
				const invitations = manages
					? db.table('invitations').filter((row) => row.tenantId === tenantId && row.status === 'pending')
					: [];
				return { members, invitations, roles };
			});
		},

		changeMember(id: MembershipId, { releaseVisits, ...changes }: MemberChanges): Promise<Membership> {
			return db.request(() => {
				const tenantId = authorize('team.manage');
				const membership = db.table('memberships').find((row) => row.id === id && row.tenantId === tenantId);
				if (!membership) throw new ApiError('not_found', localize('error.membership_not_found'));
				assertManageable(tenantId, membership.roleId);
				const next = {
					...membership,
					...changes,
					revision: membership.revision + 1,
					updatedAt: new Date().toISOString(),
				};
				if (next.roleId !== membership.roleId) assertManageable(tenantId, next.roleId);
				if (next.roleId !== membership.roleId || (next.status === 'active' && membership.status === 'inactive'))
					assertRoleAvailable(tenantId, next.roleId);
				protectFinalAdministrator(tenantId, membership, next);
				db.replace(
					'memberships',
					db.table('memberships').map((row) => (row.id === id ? next : row)),
				);
				const label = memberLabel(membership.userId);
				const log = (verb: string) => audit(tenantId, `membership.${verb}`, 'membership', id, label);
				if (changes.roleId && changes.roleId !== membership.roleId) log('role_changed');
				if (changes.status === 'inactive' && membership.status === 'active') {
					signOut(membership.userId);
					if (releaseVisits) releaseFutureVisits(tenantId, membership.userId);
					log('deactivated');
				}
				if (changes.status === 'active' && membership.status === 'inactive') log('reactivated');
				if (changes.jobTitle !== undefined && changes.jobTitle !== membership.jobTitle) log('updated');
				return next;
			}, ['memberships', 'audit', 'sessions', 'appointments', 'visitReserves']);
		},

		/** Ends every sign-in of the person; their devices must sign in again. */
		signOutMember(id: MembershipId): Promise<void> {
			return db.request(() => {
				const tenantId = authorize('team.manage');
				const membership = db.table('memberships').find((row) => row.id === id && row.tenantId === tenantId);
				if (!membership) throw new ApiError('not_found', localize('error.membership_not_found'));
				assertManageable(tenantId, membership.roleId);
				signOut(membership.userId);
				audit(tenantId, 'membership.signed_out', 'membership', id, memberLabel(membership.userId));
			}, ['sessions', 'audit']);
		},
	};
}
