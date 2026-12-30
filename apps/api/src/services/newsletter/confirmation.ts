import { type Tx } from '@clinks/db/scope';
import { ApiError } from '../../errors.ts';
import { audit } from '../audit.ts';
import type { Caller } from '../context.ts';
import { recordConsent } from './consents.ts';
import { partyWithLabels } from './subscribers.ts';

export async function confirmRequest(tx: Tx, tenantId: string, newsletterRequestId: string, now: Date, caller: Caller) {
	const request = await tx
		.selectFrom('newsletterRequests')
		.innerJoin('newsletterForms', 'newsletterForms.id', 'newsletterRequests.formId')
		.select([
			'newsletterRequests.firstName',
			'newsletterRequests.lastName',
			'newsletterRequests.email',
			'newsletterRequests.ipHash',
			'newsletterForms.labels',
			'newsletterRequests.consentText',
			'newsletterRequests.createdAt',
			'newsletterForms.consentText as currentText',
			'newsletterForms.updatedAt as formUpdatedAt',
		])
		.where('newsletterRequests.id', '=', newsletterRequestId)
		.executeTakeFirst();
	if (!request) throw new ApiError(410, 'error.ws.newsletter_link_invalid');

	// During a rolling upgrade an old link is safe only if the form has not changed since the request.
	if (request.consentText === null && request.formUpdatedAt > request.createdAt)
		throw new ApiError(410, 'error.ws.newsletter_link_invalid');
	const partyId = await partyWithLabels(tx, tenantId, request, now);
	await recordConsent(
		tx,
		{
			tenantId,
			partyId,
			status: 'subscribed',
			source: 'form',
			email: request.email,
			consentText: request.consentText ?? request.currentText,
			ipHash: request.ipHash,
		},
		now,
	);
	await tx.deleteFrom('newsletterRequests').where('id', '=', newsletterRequestId).execute();
	await audit(tx, { action: 'newsletter.confirmed', actorId: null, tenantId, target: partyId }, caller);
}
