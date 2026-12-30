import { availableAudience } from '@clinks/domain/audience-labels';
import { loadSuppressions } from '../mail/suppressions.ts';
import { type Tx } from '@clinks/db/scope';
import { matchesLabels } from '@clinks/domain/contact-labels';
import { newsletterAddress } from '@clinks/domain/party-contactable';
import type { LabelId, PartyId } from '@clinks/domain/ids';
import { labelOptions } from '../parties/label-options.ts';
import { placeholderRecipient, type PlaceholderRecipient } from '@clinks/domain/placeholders';
import { sql } from 'kysely';
import { loadPartyAggregates } from '../parties/aggregate.ts';

export type Recipient = PlaceholderRecipient & { id: string; email: string };

/** Subscribed parties with any label of each group the campaign names (`matchesLabels`) and a reachable email. */

export async function campaignAudience(
	tx: Tx,
	labels: readonly LabelId[],
): Promise<{ recipients: Recipient[]; suppressed: number }> {
	if (labels.length === 0) return { recipients: [], suppressed: 0 };
	const options = await labelOptions(tx, labels);
	if (!availableAudience(labels, options)) return { recipients: [], suppressed: 0 };

	const partyRows = await tx
		.selectFrom('parties')
		.select(['id', 'labels'])
		.where('newsletter', '=', 'subscribed')
		.where('archived', '=', false)
		.where(sql<boolean>`labels ?| ${sql.val([...labels])}::text[]`)
		.execute();

	const matchingIds = partyRows
		.filter((row) => matchesLabels((row.labels ?? []) as LabelId[], labels, (id) => options.get(id)?.group.id))
		.map((row) => row.id as PartyId);
	if (matchingIds.length === 0) return { recipients: [], suppressed: 0 };

	const aggregates = await loadPartyAggregates(tx, matchingIds);

	const blocked = await loadSuppressions(tx);
	let suppressed = 0;
	const recipients: Recipient[] = [];
	for (const id of matchingIds) {
		const agg = aggregates.get(id);
		if (!agg) continue;
		const email = newsletterAddress(agg);
		if (!email) continue;

		if (blocked(email, 'campaign')) {
			suppressed++;
			continue;
		}
		recipients.push({
			id: agg.party.id,
			email,
			...placeholderRecipient(agg.identity),
		});
	}

	return { recipients, suppressed };
}
