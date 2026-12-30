import { type Tx } from '@clinks/db/scope';
import type { PartyLink } from '@clinks/domain/party-links';
import { partyLinkKey } from '@clinks/domain/party-links';
import { uuid } from '../../crypto.ts';
/**
 * The `check_party_link` trigger forbids moving a link to another party, so every link touching the merged party is
 * removed and the planned ones that the party that stays does not have yet are inserted.
 */
export async function reconcileLinks(
	tx: Tx,
	scope: { tenantId: string; mergeId: string },
	before: readonly PartyLink[],
	planned: readonly PartyLink[],
	now: Date,
) {
	const { tenantId, mergeId } = scope;
	await tx
		.deleteFrom('party_links')
		.where((eb) => eb.or([eb('partyId', '=', mergeId), eb('linkedPartyId', '=', mergeId)]))
		.execute();
	const kept = new Set(
		before.filter((link) => link.partyId !== mergeId && link.linkedPartyId !== mergeId).map(partyLinkKey),
	);
	for (const link of planned) {
		if (kept.has(partyLinkKey(link))) continue;
		kept.add(partyLinkKey(link));
		await tx
			.insertInto('party_links')
			.values({
				id: uuid(),
				tenantId,
				partyId: link.partyId,
				linkedPartyId: link.linkedPartyId,
				kind: link.kind,
				role: link.role,
				note: link.note,
				createdAt: now,
				updatedAt: now,
			})
			.execute();
	}
}
