import { newsletterAddress } from '@clinks/domain/party-contactable';
import { loadPartyAggregate } from '../parties/aggregate.ts';
import { type Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { isSuppressed } from '../mail/suppressions.ts';

/** A queued or retried newsletter can outlive a change of consent or removal of the contact point. */
export async function mayDeliverCampaign(tx: Tx, partyId: string, email: string) {
	const current = await tx
		.selectFrom('parties')
		.innerJoin('party_contact_points', 'party_contact_points.partyId', 'parties.id')
		.select('parties.newsletterEmail')
		.where('parties.id', '=', partyId)
		.where('newsletter', '=', 'subscribed')
		.where('archived', '=', false)
		.where('channel', '=', 'email')
		.where(sql<string>`lower(trim(value))`, '=', email)
		.executeTakeFirst();
	if (!current || (await isSuppressed(tx, email, 'campaign'))) return false;
	if (current.newsletterEmail) return current.newsletterEmail === email;
	const aggregate = await loadPartyAggregate(tx, partyId);
	return aggregate && newsletterAddress(aggregate) === email;
}
