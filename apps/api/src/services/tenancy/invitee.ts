import type { InvitationRow } from '@clinks/db/schema';
import { asTenantSystem, type Tx } from '@clinks/db/scope';
import { uuid } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import { audit } from '../audit.ts';
import { useUp } from '../auth/one-time.ts';
import type { Caller } from '../context.ts';
import { bootstrapEmployeeParty } from '../parties/employee.ts';
import { lockSettings } from './access.ts';
import { assertRoleAvailable } from './role-templates.ts';

type Invitee = { id: string; email: string; firstName: string; lastName: string };

/** Acquire the same locks in the same order as a resend or revocation. A failed
 * entitlement check leaves the old token untouched until its original expiry. */
async function claimInvitation(tx: Tx, invitation: InvitationRow, linkId: string, now: () => Date) {
	const { tenantId, id } = invitation;
	await lockSettings(tx, tenantId);
	const row = await tx
		.selectFrom('invitations')
		.select(['roleId', 'email', 'expiresAt'])
		.where('tenantId', '=', tenantId)
		.where('id', '=', id)
		.where('status', '=', 'pending')
		.forUpdate()
		.executeTakeFirst();
	if (!row || row.email !== invitation.email || row.roleId !== invitation.roleId)
		throw new ApiError(409, 'error.invitation_used');
	const role = await tx
		.selectFrom('roles')
		.select('template')
		.where('tenantId', '=', tenantId)
		.where('id', '=', row.roleId)
		.executeTakeFirstOrThrow();
	await assertRoleAvailable(tx, tenantId, role);
	const current = now();
	if (row.expiresAt <= current) throw new ApiError(410, 'error.invitation_expired');
	if (!(await useUp(tx, linkId, current))) throw new ApiError(409, 'error.invitation_used');
	await tx
		.updateTable('invitations')
		.set({ status: 'accepted', updatedAt: current })
		.where('id', '=', id)
		.where('tenantId', '=', tenantId)
		.executeTakeFirstOrThrow();
	return current;
}

async function createInvitee(tx: Tx, person: Invitee, passwordHash: string, locale: Caller['locale'], current: Date) {
	const userId = person.id;
	await tx
		.insertInto('users')
		.values({
			...person,
			locale,
			globalRole: null,
			emailVerifiedAt: current,
		})
		.execute()
		.catch((error: { code?: string }) => {
			if (error.code === '23505') throw new ApiError(409, 'error.email_taken');
			throw error;
		});
	await tx
		.insertInto('auth.credentials')
		.values({ userId, passwordHash, totpSecret: null, totpEnabledAt: null, lockedUntil: null })
		.execute();
}

export async function joinTeam(
	tx: Tx,
	invitation: InvitationRow,
	linkId: string,
	person: Invitee,
	passwordHash: string | null,
	caller: Caller,
	now: () => Date,
) {
	const current = await claimInvitation(tx, invitation, linkId, now);
	if (passwordHash) await createInvitee(tx, person, passwordHash, caller.locale, current);
	const userId = person.id;
	await tx
		.insertInto('memberships')
		.values({ id: uuid(), tenantId: invitation.tenantId, userId, roleId: invitation.roleId })
		.execute()
		.catch((error: { code?: string }) => {
			if (error.code === '23505') throw new ApiError(409, 'error.ws.already_member');
			if (error.code === '23503') throw new ApiError(404, 'error.role_not_found');
			throw error;
		});
	// Read and written with the tenant's own view: the new member's role may not show them the directory.
	await asTenantSystem(tx, { tenantId: invitation.tenantId, userId }, () =>
		bootstrapEmployeeParty(tx, invitation.tenantId, person),
	);
	await audit(
		tx,
		{ action: 'invitation.accepted', actorId: userId, tenantId: invitation.tenantId, target: invitation.id },
		caller,
	);
}
