import { addDays, toCalendarDate } from '@clinks/domain/dates';
import { newId, type InvitationId, type RoleId, type TenantId, type UserId } from '@clinks/domain/ids';
import type { Invitation } from '@clinks/domain/tenancy';
import type { TableReader } from '../../data/database.ts';
import { stamp } from '../../data/database.ts';
import type { AccountAccess } from './access.ts';

export function invitationRows(db: TableReader, authError: AccountAccess['authError']) {
	function insertInvitation(tenantId: TenantId, email: string, roleId: RoleId, invitedBy: UserId): Invitation {
		const invitation = stamp<Invitation>({
			id: newId(),
			tenantId,
			email,
			roleId,
			status: 'pending',
			invitedBy,
			expiresAt: new Date(`${addDays(toCalendarDate(new Date()), 7)}T23:59:59`).toISOString(),
		});
		db.table('invitations').push(invitation);
		return invitation;
	}

	function pendingInvitation(id: InvitationId) {
		const invitation = db.table('invitations').find((row) => row.id === id && row.status === 'pending');
		if (!invitation) throw authError('not_found', 'error.invitation_invalid');
		if (new Date(invitation.expiresAt) < new Date()) throw authError('validation', 'error.invitation_expired');

		return invitation;
	}
	return { insertInvitation, pendingInvitation };
}
export type InvitationRows = ReturnType<typeof invitationRows>;
