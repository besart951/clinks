import type { InvitationRow } from '@clinks/db/schema';
import { type Tx } from '@clinks/db/scope';
import { coversRole } from '@clinks/domain/permissions';
import { uuid } from '../../crypto.ts';
import { ApiError, forbidden } from '../../errors.ts';
import { lifetimes } from '../auth/one-time.ts';
import { type ActiveRole } from '../permissions.ts';
import { assertRoleAvailable } from './role-templates.ts';

export async function createPending(
	tx: Tx,
	tenantId: string,
	invitedBy: string,
	input: { email: string; roleId: string },
	now: Date,
) {
	const member = await tx
		.selectFrom('memberships')
		.innerJoin('users', 'users.id', 'memberships.userId')
		.select('memberships.id')
		.where('memberships.tenantId', '=', tenantId)
		.where('users.email', '=', input.email)
		.executeTakeFirst();
	if (member) throw new ApiError(409, 'error.ws.already_member', { email: 'error.ws.already_member' });
	const id = uuid();
	return tx
		.insertInto('invitations')
		.values({
			id,
			tenantId,
			email: input.email,
			roleId: input.roleId,
			expiresAt: new Date(now.getTime() + lifetimes.invitation),
			invitedBy,
		})
		.returningAll()
		.executeTakeFirstOrThrow()
		.catch((error: { code?: string }) => {
			if (error.code === '23505') throw new ApiError(409, 'error.conflict');
			if (error.code === '23503') throw new ApiError(404, 'error.role_not_found');
			throw error;
		});
}

export async function pendingInvitation(tx: Tx, tenantId: string, id: string) {
	const row = await tx
		.selectFrom('invitations')
		.selectAll()
		.where('tenantId', '=', tenantId)
		.where('id', '=', id)
		.where('status', '=', 'pending')
		.forUpdate()
		.executeTakeFirst();
	if (!row) throw new ApiError(404, 'error.invitation_invalid');
	return row;
}

export async function changeInvitation(tx: Tx, invitation: InvitationRow, action: 'revoke' | 'resend', now: Date) {
	const { id, tenantId } = invitation;
	await tx
		.updateTable('invitations')
		.set(
			action === 'revoke'
				? { status: 'revoked', updatedAt: now }
				: { expiresAt: new Date(now.getTime() + lifetimes.invitation), updatedAt: now },
		)
		.where('tenantId', '=', tenantId)
		.where('id', '=', id)
		.executeTakeFirstOrThrow();
	await tx
		.updateTable('auth.oneTimeTokens')
		.set({ usedAt: now })
		.where('tenantId', '=', tenantId)
		.where('invitationId', '=', id)
		.where('usedAt', 'is', null)
		.execute();
}

export async function invitationRole(
	tx: Tx,
	tenantId: string,
	actor: ActiveRole,
	roleId: string,
	action: 'invite' | 'revoke' | 'resend',
) {
	const role = await tx
		.selectFrom('roles')
		.select(['id', 'permissions', 'kind', 'template', 'name'])
		.where('id', '=', roleId)
		.where('tenantId', '=', tenantId)
		.executeTakeFirst();
	if (!role) throw new ApiError(404, 'error.role_not_found', { roleId: 'error.role_not_found' });

	if (!coversRole(actor, role)) throw forbidden();
	if (action !== 'revoke') await assertRoleAvailable(tx, tenantId, role);
	return role;
}
