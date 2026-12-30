import { newId, type InvitationId } from '@clinks/domain/ids';
import type { Invitation, Membership } from '@clinks/domain/tenancy';
import type { TableRequest, TableTransaction } from '../../data/database.ts';
import { stamp } from '../../data/database.ts';
import type { AccountAccess } from './access.ts';
import type { InvitationRows } from './invitation-rows.ts';
import type { MembershipPolicy } from './membership-policy.ts';
import type { UserRows } from './users.ts';

type Dependencies = { db: TableTransaction; recipient: TableRequest; password: string } & Pick<AccountAccess, 'audit'> &
	Pick<UserRows, 'insertUser'> &
	Pick<MembershipPolicy, 'assertRoleAvailable'> &
	Pick<InvitationRows, 'pendingInvitation'>;

export function demoInvitee({
	db,
	recipient,
	assertRoleAvailable,
	audit,
	insertUser,
	pendingInvitation,
	password,
}: Dependencies) {
	return {
		/** Public view of an invitation link: which workspace, which role, for which address. */
		invitationDetails(
			id: InvitationId,
		): Promise<{ invitation: Invitation; tenantName: string; roleName: string; existingUser: boolean }> {
			return recipient.request(() => {
				const invitation = pendingInvitation(id);
				return {
					invitation,
					tenantName: recipient.table('tenants').find((row) => row.id === invitation.tenantId)?.name ?? '',
					roleName: recipient.table('roles').find((row) => row.id === invitation.roleId)?.name ?? '',
					existingUser: recipient.table('users').some((row) => row.email === invitation.email),
				};
			});
		},

		/** Simulates the invitee clicking the link in the email, so the flow can be tried without a mailbox. */
		acceptInvitation(
			id: InvitationId,
			name: { firstName: string; lastName: string; password?: string },
		): Promise<Membership> {
			return db.request(() => {
				const invitation = pendingInvitation(id);
				assertRoleAvailable(invitation.tenantId, invitation.roleId);
				let user = db.table('users').find((row) => row.email === invitation.email);
				if (!user) {
					user = insertUser({
						email: invitation.email,
						firstName: name.firstName || invitation.email.split('@')[0],
						lastName: name.lastName,
						password: name.password ?? password,
						avatarColor: '#1d4ed8',
						emailVerified: true,
					});
				}
				const membership = stamp<Membership>({
					id: newId(),
					tenantId: invitation.tenantId,
					userId: user.id,
					roleId: invitation.roleId,
					status: 'active',
					jobTitle: '',
				});
				db.table('memberships').push(membership);
				db.replace(
					'invitations',
					db.table('invitations').map((row) => (row.id === id ? { ...row, status: 'accepted' as const } : row)),
				);
				audit(invitation.tenantId, 'invitation.accepted', 'invitation', id, invitation.email, invitation.invitedBy);
				return membership;
			}, ['users', 'memberships', 'invitations', 'audit']);
		},
	};
}
