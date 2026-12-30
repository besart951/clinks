import type { EmploymentId } from '../../shared/ids.ts';
import { type Party } from '../party.ts';
import { enforceSinglePrimaryEmployment, type PartyEmployment } from '../party-employments.ts';

function employmentKey(employment: PartyEmployment): string {
	return [employment.personPartyId, employment.organizationPartyId, employment.roleTitle.trim().toLowerCase()].join(
		'|',
	);
}

export function mergeEmployments(
	keepEmployments: readonly PartyEmployment[],
	mergeEmploymentsList: readonly PartyEmployment[],
	keepPartyId: Party['id'],
	mergePartyId: Party['id'],
) {
	let result: PartyEmployment[] = [];
	const seen = new Map<string, EmploymentId>();
	const employmentReplacements = new Map<EmploymentId, EmploymentId>();

	const appendEmployment = (employment: PartyEmployment) => {
		const repointed: PartyEmployment = {
			...employment,
			personPartyId: employment.personPartyId === mergePartyId ? keepPartyId : employment.personPartyId,
			organizationPartyId:
				employment.organizationPartyId === mergePartyId ? keepPartyId : employment.organizationPartyId,
		};
		const key = employmentKey(repointed);
		const survivor = seen.get(key);
		if (survivor) {
			if (survivor !== repointed.id) employmentReplacements.set(repointed.id, survivor);
			return;
		}
		seen.set(key, repointed.id);
		const hasPrimary = result.some(
			(existing) =>
				existing.tenantId === repointed.tenantId &&
				existing.personPartyId === repointed.personPartyId &&
				existing.isPrimary,
		);
		const normalized: PartyEmployment = hasPrimary ? { ...repointed, isPrimary: false } : repointed;
		result = enforceSinglePrimaryEmployment(result, normalized);
	};

	for (const employment of keepEmployments) appendEmployment(employment);
	for (const employment of mergeEmploymentsList) appendEmployment(employment);
	return { employments: result, employmentReplacements };
}

type ScopedEntry = {
	id: string;
	partyId: string;
	context: string;
	channel?: string;
	employmentId: string | null;
	isPrimary: boolean;
};

/** Reassigns scoped entries when jobs merge or are deleted. An existing primary at the destination wins. */
export function reboundEmploymentEntries<T extends EmploymentId | null>(
	entries: readonly ScopedEntry[],
	replacements: ReadonlyMap<string, T>,
): Map<string, { employmentId: T; isPrimary: boolean }> {
	const scope = (entry: ScopedEntry, job: string | null) =>
		[entry.partyId, entry.context, entry.channel ?? '', job ?? ''].join('|');
	const occupied = new Set(
		entries
			.filter((entry) => entry.isPrimary && !replacements.has(entry.employmentId ?? ''))
			.map((entry) => scope(entry, entry.employmentId)),
	);
	const updates = new Map<string, { employmentId: T; isPrimary: boolean }>();
	for (const entry of [...entries].sort((a, b) => a.id.localeCompare(b.id))) {
		const employmentId = replacements.get(entry.employmentId ?? '');
		if (employmentId === undefined) continue;
		const key = scope(entry, employmentId);
		const isPrimary = entry.isPrimary && !occupied.has(key);
		if (isPrimary) occupied.add(key);
		updates.set(entry.id, { employmentId, isPrimary });
	}
	return updates;
}
