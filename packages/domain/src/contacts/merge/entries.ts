import { type Party } from '../party.ts';
import { type PartyAddress } from '../party-addresses.ts';
import { normalizeContactPointValue, type PartyContactPoint } from '../party-contact-points.ts';

function contactPointKey(point: PartyContactPoint): string {
	return [
		point.channel,
		point.context,
		point.employmentId ?? '',
		normalizeContactPointValue(point.channel, point.value),
	].join('|');
}

function addressKey(address: PartyAddress): string {
	return [
		address.context,
		address.employmentId ?? '',
		address.street.trim().toLowerCase(),
		address.houseNumber.trim().toLowerCase(),
		address.extra.trim().toLowerCase(),
		address.zip.trim().toLowerCase(),
		address.city.trim().toLowerCase(),
		address.country.trim().toLowerCase(),
	].join('|');
}

/** Prefer the surviving person's entries, including the primary per employment and channel. */
function mergeEntries<T extends PartyContactPoint | PartyAddress>(
	keep: readonly T[],
	merge: readonly T[],
	partyId: Party['id'],
	keyOf: (entry: T) => string,
): T[] {
	const seen = new Set<string>();
	const primaries = new Set<string>();
	const result: T[] = [];
	for (const entry of [...keep, ...merge]) {
		const key = keyOf(entry);
		if (seen.has(key)) continue;
		seen.add(key);
		const scope = [entry.tenantId, 'channel' in entry ? entry.channel : '', entry.context, entry.employmentId].join(
			'|',
		);
		const isPrimary = entry.isPrimary && !primaries.has(scope);
		if (isPrimary) primaries.add(scope);
		result.push({ ...entry, partyId, isPrimary });
	}
	return result;
}

export function mergeContactPoints(
	keep: readonly PartyContactPoint[],
	merge: readonly PartyContactPoint[],
	partyId: Party['id'],
) {
	return mergeEntries(keep, merge, partyId, contactPointKey);
}

export function mergeAddresses(keep: readonly PartyAddress[], merge: readonly PartyAddress[], partyId: Party['id']) {
	return mergeEntries(keep, merge, partyId, addressKey);
}
