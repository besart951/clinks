import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { type Tx } from '@clinks/db/scope';
import { hashSecret } from '../../crypto.ts';
import { ApiError, forbidden, unauthorized } from '../../errors.ts';
import { verifyRecipient, viewerModes } from './viewer-identity.ts';

const invalidInvite = () => new ApiError(400, 'error.invitation_invalid');
interface ActiveInvitation {
	id: string;
	partyId: string;
	expiresAt: Date;
}
type Proof = { token: string } | { id: string; partyId: string | null };

/** A link and an emailed code for the link share one single-use invitation.
 * Check time and the current recipient only after acquiring the ticket lock. */
export async function viewerAdmission(
	tx: Tx,
	context: ViewerContext,
	email: string,
	now: () => Date,
	proof?: Proof,
): Promise<ActiveInvitation | null> {
	if (context.scope !== 'physio') throw forbidden();
	if (!proof) return publicAdmission(tx, context, email);
	const query = tx
		.selectFrom('auth.mediaViewerTickets')
		.select(['id', 'partyId', 'expiresAt'])
		.where('tenantId', '=', context.tenantId)
		.where('scope', '=', context.scope)
		.where('purpose', '=', 'invite')
		.where('email', '=', email)
		.where('usedAt', 'is', null)
		.forUpdate();
	const invitation = await (
		'token' in proof ? query.where('digest', '=', hashSecret(proof.token)) : query.where('id', '=', proof.id)
	).executeTakeFirst();
	if (!invitation?.partyId || invitation.expiresAt <= now() || ('id' in proof && proof.partyId !== invitation.partyId))
		throw invalidInvite();
	if (!(await viewerModes(tx, context)).personalAssignments) throw forbidden();
	await verifyRecipient(tx, invitation.partyId, email);
	return { ...invitation, partyId: invitation.partyId };
}

async function publicAdmission(tx: Tx, context: ViewerContext, email: string) {
	const modes = await viewerModes(tx, context);
	if (modes.sales && modes.publicCatalog) return null;
	const known = await tx
		.selectFrom('auth.mediaViewers')
		.select('id')
		.where('tenantId', '=', context.tenantId)
		.where('scope', '=', 'physio')
		.where('email', '=', email)
		.where('verifiedAt', 'is not', null)
		.executeTakeFirst();
	if (!known) throw unauthorized();
	return null;
}

export async function claimInvitation(tx: Tx, invitation: ActiveInvitation, now: Date) {
	if (invitation.expiresAt <= now) throw invalidInvite();
	await tx.updateTable('auth.mediaViewerTickets').set({ usedAt: now }).where('id', '=', invitation.id).execute();
}
