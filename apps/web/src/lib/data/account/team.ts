import type { TeamResponse } from '@clinks/contracts/account/team';
import type { InvitationId, MembershipId, RoleId, UserId } from '@clinks/domain/ids';
import { roleGrants } from '@clinks/domain/permissions';
import type { Invitation, Membership, Role } from '@clinks/domain/tenancy';
import type { InvitationOperations, TeamOperations } from '../account.ts';
import { roleFor, type Member, type MemberChanges } from '../account.ts';
import type { AccountConnection } from './connection.ts';
import { stamps } from './connection.ts';
type InvitationRow = Pick<Invitation, 'id' | 'email' | 'roleId' | 'status' | 'expiresAt' | 'invitedBy' | 'createdAt'>;

export function remoteTeam({
	db,
	caller,
	client,
	refreshAccount,
}: AccountConnection): TeamOperations & InvitationOperations {
	async function members() {
		const tenantId = caller.tenantId()!;
		const role = roleFor(db, caller.userId(), tenantId);
		const [team, invites] = await Promise.all([
			client.request<TeamResponse>('GET', '/tenant/team'),
			roleGrants(role, 'team.manage') ? client.request<InvitationRow[]>('GET', '/tenant/invitations') : [],
		]);
		const roles = team.roles.map((row) => ({ ...stamps(), ...row }) as Role);
		const members: Member[] = team.people.map(({ membership, user, access }) => ({
			membership: { ...stamps(), ...membership } as Membership,
			user: { ...user, id: user.id as UserId },
			role: roles.find((r) => r.id === membership.roleId)!,
			access,
		}));
		return {
			members,
			roles,
			invitations: invites.filter((row) => row.status === 'pending').map((row) => ({ ...stamps(), ...row, tenantId })),
		};
	}
	return {
		members,
		async invite(email: string, roleId: RoleId) {
			const row = await client.request<InvitationRow>('POST', '/tenant/invitations', { email, roleId });
			db.touch('invitations');
			return { ...stamps(), ...row, tenantId: caller.tenantId()! };
		},
		async revokeInvitation(id: InvitationId) {
			await client.request('DELETE', '/tenant/invitations/' + id);
			db.touch('invitations');
		},
		async resendInvitation(id: InvitationId) {
			await client.request('POST', '/tenant/invitations/' + id + '/resend');
			db.touch('invitations');
		},
		async changeMember(id: MembershipId, changes: MemberChanges) {
			await client.request('POST', '/tenant/members/' + id, changes);
			const member = (await members()).members.find((member) => member.membership.id === id)!;
			db.touch('memberships');
			await refreshAccount();
			return member.membership;
		},
		async signOutMember(id: MembershipId) {
			await client.request('POST', `/tenant/members/${id}/sign-out`);
			db.touch('memberships');
		},
	};
}
