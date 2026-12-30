import { invitationSchema } from '@clinks/contracts/forms/team';
import { type InvitationId, type RoleId, type TenantId } from '@clinks/domain/ids';
import type { Invitation } from '@clinks/domain/tenancy';
import { ApiError } from '../../data/api-error.ts';
import { validationError } from '../../data/repository.ts';
import type { InvitationOperations } from '../../data/account.ts';
import type { TableTransaction } from '../../data/database.ts';
import type { AccountAccess } from './access.ts';
import type { InvitationRows } from './invitation-rows.ts';
import type { MembershipPolicy } from './membership-policy.ts';

type Dependencies = { db: TableTransaction } & Pick<
	AccountAccess,
	'localize' | 'authError' | 'requireUser' | 'authorize' | 'audit'
> &
	Pick<MembershipPolicy, 'assertRoleAvailable' | 'assertManageable'> &
	Pick<InvitationRows, 'insertInvitation'>;

export function demoInvitations({
	db,
	assertRoleAvailable,
	assertManageable,
	audit,
	authError,
	authorize,
	insertInvitation,
	localize,
	requireUser,
}: Dependencies): InvitationOperations {
	function pending(tenantId: TenantId, id: InvitationId) {
		const invitation = db
			.table('invitations')
			.find((row) => row.tenantId === tenantId && row.id === id && row.status === 'pending');
		if (!invitation) throw authError('not_found', 'error.invitation_invalid');
		assertManageable(tenantId, invitation.roleId);
		return invitation;
	}

	return {
		invite(email: string, roleId: RoleId): Promise<Invitation> {
			return db.request(() => {
				const tenantId = authorize('team.manage');
				const error = validationError(invitationSchema, { email }, (key) => localize(key));
				if (error) throw error;
				assertManageable(tenantId, roleId);
				const normalized = email.trim().toLowerCase();
				const memberIds = db
					.table('memberships')
					.filter((row) => row.tenantId === tenantId)
					.map((row) => row.userId);
				if (db.table('users').some((row) => memberIds.includes(row.id) && row.email === normalized)) {
					throw new ApiError('validation', localize('error.validation'), {
						email: localize('error.ws.already_member'),
					});
				}
				assertRoleAvailable(tenantId, roleId);
				const invitation = insertInvitation(tenantId, normalized, roleId, requireUser());
				audit(tenantId, 'invitation.created', 'invitation', invitation.id, normalized);
				return invitation;
			}, ['invitations', 'audit']);
		},

		resendInvitation(id: InvitationId): Promise<void> {
			return db.request(() => {
				const tenantId = authorize('team.manage');
				const invitation = pending(tenantId, id);
				assertRoleAvailable(tenantId, invitation.roleId);
				db.replace(
					'invitations',
					db
						.table('invitations')
						.map((row) =>
							row.id === id && row.tenantId === tenantId
								? { ...row, expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(), revision: row.revision + 1 }
								: row,
						),
				);
				audit(tenantId, 'invitation.resent', 'invitation', id, invitation.email);
			}, ['invitations', 'audit']);
		},

		revokeInvitation(id: InvitationId): Promise<void> {
			return db.request(() => {
				const tenantId = authorize('team.manage');
				const invitation = pending(tenantId, id);
				db.replace(
					'invitations',
					db.table('invitations').map((row) => (row.id === id ? { ...row, status: 'revoked' as const } : row)),
				);
				audit(tenantId, 'invitation.revoked', 'invitation', id, invitation.email);
			}, ['invitations', 'audit']);
		},
	};
}
