import { uniteLabels } from './contact-labels.ts';
import type { EmploymentId, LabelId } from './ids.ts';
import { computePartyDisplayName, type Party, type PartyIdentity } from './party.ts';
import { enforceSinglePrimaryAddress, type PartyAddress } from './party-addresses.ts';
import {
	enforceSinglePrimaryContactPoint,
	normalizeContactPointValue,
	type PartyContactPoint,
} from './party-contact-points.ts';
import type { PartyAggregate } from './party-contactable.ts';
import { enforceSinglePrimaryEmployment, type PartyEmployment } from './party-employments.ts';
import type {
	ClientFacet,
	EmployeeFacet,
	FinanceFacet,
	PartyFacets,
	PatientFacet,
	ReferrerFacet,
} from './party-facets.ts';
import type { PartyLink } from './party-links.ts';
import type { PartyRoleEntry } from './party-roles.ts';
import type { LabelGroup } from './contact-labels.ts';
import type { NewsletterStatus } from './contacts.ts';

export type PartyMergeFailureReason = 'same_party' | 'kind_mismatch';

export type PartyMergePlan =
	| { ok: false; reason: PartyMergeFailureReason }
	| {
			ok: true;
			party: Party;
			identity: PartyIdentity;
			roles: PartyRoleEntry[];
			contactPoints: PartyContactPoint[];
			addresses: PartyAddress[];
			employments: PartyEmployment[];
			employmentReplacements: ReadonlyMap<EmploymentId, EmploymentId>;
			facets: PartyFacets;
			links: PartyLink[];
	  };

export type MergeOptions = {
	groupOf?: (id: LabelId) => Pick<LabelGroup, 'id' | 'multiple'> | undefined;
};

function pickText(primary: string, fallback: string): string {
	return primary.trim() ? primary.trim() : fallback.trim();
}

function mergeNotes(primary: string, secondary: string): string {
	return [primary.trim(), secondary.trim()]
		.filter((note, index, list) => note !== '' && list.indexOf(note) === index)
		.join('\n\n');
}

function mergeNewsletter(left?: NewsletterStatus, right?: NewsletterStatus): NewsletterStatus {
	if (left === 'unsubscribed' || right === 'unsubscribed') return 'unsubscribed';
	if (left === 'subscribed' || right === 'subscribed') return 'subscribed';
	if (left === 'pending' || right === 'pending') return 'pending';
	return 'none';
}

function mergeIdentity(keep: PartyIdentity, merge: PartyIdentity): PartyIdentity {
	if (keep.kind === 'organization' && merge.kind === 'organization') {
		return {
			kind: 'organization',
			organization: {
				...keep.organization,
				name: pickText(keep.organization.name, merge.organization.name),
				legalForm: pickText(keep.organization.legalForm, merge.organization.legalForm),
				uidNumber: pickText(keep.organization.uidNumber, merge.organization.uidNumber),
				vatNumber: pickText(keep.organization.vatNumber, merge.organization.vatNumber),
				industry: pickText(keep.organization.industry, merge.organization.industry),
			},
		};
	}
	if (keep.kind === 'person' && merge.kind === 'person') {
		return {
			kind: 'person',
			person: {
				...keep.person,
				firstName: pickText(keep.person.firstName, merge.person.firstName),
				lastName: pickText(keep.person.lastName, merge.person.lastName),
				salutation: pickText(keep.person.salutation, merge.person.salutation),
				title: pickText(keep.person.title, merge.person.title),
				birthday: keep.person.birthday ?? merge.person.birthday,
				gender: pickText(keep.person.gender, merge.person.gender),
			},
		};
	}
	return keep;
}

function mergeRoles(
	keepRoles: readonly PartyRoleEntry[],
	mergeRolesList: readonly PartyRoleEntry[],
	keepPartyId: Party['id'],
): PartyRoleEntry[] {
	const seen = new Set(keepRoles.map((entry) => entry.role));
	const added = mergeRolesList
		.filter((entry) => !seen.has(entry.role))
		.map((entry) => ({ ...entry, partyId: keepPartyId }));
	return [...keepRoles, ...added];
}

function contactPointKey(point: PartyContactPoint): string {
	return [
		point.channel,
		point.context,
		point.employmentId ?? '',
		normalizeContactPointValue(point.channel, point.value),
	].join('|');
}

function mergeContactPoints(
	keepPoints: readonly PartyContactPoint[],
	mergePoints: readonly PartyContactPoint[],
	keepPartyId: Party['id'],
): PartyContactPoint[] {
	let result: PartyContactPoint[] = [];
	const seenKeys = new Set<string>();

	const appendPoint = (point: PartyContactPoint) => {
		const repointed: PartyContactPoint = { ...point, partyId: keepPartyId };
		const key = contactPointKey(repointed);
		if (seenKeys.has(key)) return;
		seenKeys.add(key);
		// Re-enforce single primary: kept party's primary wins over a second primary in the same scope.
		const hasPrimaryInScope = result.some(
			(existing) =>
				existing.tenantId === repointed.tenantId &&
				existing.channel === repointed.channel &&
				existing.context === repointed.context &&
				existing.employmentId === repointed.employmentId &&
				existing.isPrimary,
		);
		const normalized: PartyContactPoint = hasPrimaryInScope ? { ...repointed, isPrimary: false } : repointed;
		result = enforceSinglePrimaryContactPoint(result, normalized);
	};

	for (const point of keepPoints) appendPoint(point);
	for (const point of mergePoints) appendPoint(point);
	return result;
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

function mergeAddresses(
	keepAddresses: readonly PartyAddress[],
	mergeAddressesList: readonly PartyAddress[],
	keepPartyId: Party['id'],
): PartyAddress[] {
	let result: PartyAddress[] = [];
	const seenKeys = new Set<string>();

	const appendAddress = (address: PartyAddress) => {
		const repointed: PartyAddress = { ...address, partyId: keepPartyId };
		const key = addressKey(repointed);
		if (seenKeys.has(key)) return;
		seenKeys.add(key);
		const hasPrimaryInScope = result.some(
			(existing) =>
				existing.tenantId === repointed.tenantId &&
				existing.context === repointed.context &&
				existing.employmentId === repointed.employmentId &&
				existing.isPrimary,
		);
		const normalized: PartyAddress = hasPrimaryInScope ? { ...repointed, isPrimary: false } : repointed;
		result = enforceSinglePrimaryAddress(result, normalized);
	};

	for (const address of keepAddresses) appendAddress(address);
	for (const address of mergeAddressesList) appendAddress(address);
	return result;
}

function employmentKey(employment: PartyEmployment): string {
	return [employment.personPartyId, employment.organizationPartyId, employment.roleTitle.trim().toLowerCase()].join(
		'|',
	);
}

function mergeEmployments(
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

function mergeClientFacet(
	keep: ClientFacet | undefined,
	merge: ClientFacet | undefined,
	partyId: Party['id'],
): ClientFacet | undefined {
	if (!keep) return merge ? { ...merge, partyId } : undefined;
	if (!merge) return keep;
	return {
		...keep,
		ahvNumber: pickText(keep.ahvNumber, merge.ahvNumber),
		insuranceNumber: pickText(keep.insuranceNumber, merge.insuranceNumber),
		billingMode: keep.billingMode ?? merge.billingMode,
		careLevel: pickText(keep.careLevel, merge.careLevel),
		klvNote: mergeNotes(keep.klvNote, merge.klvNote),
		region: pickText(keep.region, merge.region),
	};
}

function mergePatientFacet(
	keep: PatientFacet | undefined,
	merge: PatientFacet | undefined,
	partyId: Party['id'],
): PatientFacet | undefined {
	if (!keep) return merge ? { ...merge, partyId } : undefined;
	if (!merge) return keep;
	return {
		...keep,
		ahvNumber: pickText(keep.ahvNumber, merge.ahvNumber),
		insuranceNumber: pickText(keep.insuranceNumber, merge.insuranceNumber),
		billingMode: keep.billingMode ?? merge.billingMode,
		referralNote: mergeNotes(keep.referralNote, merge.referralNote),
	};
}

function mergeEmployeeFacet(
	keep: EmployeeFacet | undefined,
	merge: EmployeeFacet | undefined,
	partyId: Party['id'],
): EmployeeFacet | undefined {
	if (!keep) return merge ? { ...merge, partyId } : undefined;
	if (!merge) return keep;
	return {
		...keep,
		userId: keep.userId ?? merge.userId,
		employeeNumber: pickText(keep.employeeNumber, merge.employeeNumber),
		jobTitle: pickText(keep.jobTitle, merge.jobTitle),
		department: pickText(keep.department, merge.department),
		weeklyTargetMinutes: keep.weeklyTargetMinutes ?? merge.weeklyTargetMinutes,
		active: keep.active || merge.active,
	};
}

function mergeFinanceFacet(
	keep: FinanceFacet | undefined,
	merge: FinanceFacet | undefined,
	partyId: Party['id'],
): FinanceFacet | undefined {
	if (!keep) return merge ? { ...merge, partyId } : undefined;
	if (!merge) return keep;
	return {
		...keep,
		debtorNumber: pickText(keep.debtorNumber, merge.debtorNumber),
		creditorNumber: pickText(keep.creditorNumber, merge.creditorNumber),
		iban: pickText(keep.iban, merge.iban),
		paymentTermDays: keep.paymentTermDays ?? merge.paymentTermDays,
		vatNumber: pickText(keep.vatNumber, merge.vatNumber),
		billingMode: keep.billingMode ?? merge.billingMode,
	};
}

function mergeReferrerFacet(
	keep: ReferrerFacet | undefined,
	merge: ReferrerFacet | undefined,
	partyId: Party['id'],
): ReferrerFacet | undefined {
	if (!keep) return merge ? { ...merge, partyId } : undefined;
	if (!merge) return keep;
	return {
		...keep,
		glnNumber: pickText(keep.glnNumber, merge.glnNumber),
		zsrNumber: pickText(keep.zsrNumber, merge.zsrNumber),
		specialty: pickText(keep.specialty, merge.specialty),
		institution: pickText(keep.institution, merge.institution),
	};
}

function mergeFacets(keep: PartyFacets, merge: PartyFacets, keepPartyId: Party['id']): PartyFacets {
	return {
		client: mergeClientFacet(keep.client, merge.client, keepPartyId),
		patient: mergePatientFacet(keep.patient, merge.patient, keepPartyId),
		employee: mergeEmployeeFacet(keep.employee, merge.employee, keepPartyId),
		finance: mergeFinanceFacet(keep.finance, merge.finance, keepPartyId),
		referrer: mergeReferrerFacet(keep.referrer, merge.referrer, keepPartyId),
	};
}

function mergeLinks(links: readonly PartyLink[], keepPartyId: Party['id'], mergePartyId: Party['id']): PartyLink[] {
	const result: PartyLink[] = [];
	const seen = new Set<string>();

	for (const link of links) {
		const partyId = link.partyId === mergePartyId ? keepPartyId : link.partyId;
		const linkedPartyId = link.linkedPartyId === mergePartyId ? keepPartyId : link.linkedPartyId;
		if (partyId === linkedPartyId) continue;

		const key = `${partyId}|${linkedPartyId}|${link.kind}|${link.role ?? ''}`;
		if (seen.has(key)) continue;
		seen.add(key);
		result.push({ ...link, partyId, linkedPartyId });
	}

	return result;
}

/**
 * Pure planner computing the target state for merging `merge` into `keep`.
 * Rejects merging the same party or parties of differing kinds (`person` vs `organization`).
 */
export function planPartyMerge(
	keep: PartyAggregate,
	merge: PartyAggregate,
	links: readonly PartyLink[] = [],
	options: MergeOptions = {},
): PartyMergePlan {
	if (keep.party.id === merge.party.id) {
		return { ok: false, reason: 'same_party' };
	}
	if (keep.party.kind !== merge.party.kind) {
		return { ok: false, reason: 'kind_mismatch' };
	}

	const identity = mergeIdentity(keep.identity, merge.identity);
	const displayName = pickText(
		computePartyDisplayName(identity),
		pickText(keep.party.displayName, merge.party.displayName),
	);
	const newsletter = mergeNewsletter(keep.party.newsletter, merge.party.newsletter);

	const subscribed =
		newsletter === 'subscribed' ? [keep.party, merge.party].filter((p) => p.newsletter === 'subscribed') : [];
	const consent = subscribed.find((p) => p.newsletterEmail) ?? subscribed[0];
	const party: Party = {
		...keep.party,
		displayName,
		language: keep.party.language ?? merge.party.language,
		notes: mergeNotes(keep.party.notes, merge.party.notes),
		labels: uniteLabels([keep.party.labels, merge.party.labels], options.groupOf ?? (() => undefined)),
		newsletter,
		newsletterEmail: consent?.newsletterEmail ?? null,
		newsletterConsentAt: consent?.newsletterConsentAt ?? null,
		reminders: keep.party.reminders && merge.party.reminders,
	};

	const { employments, employmentReplacements } = mergeEmployments(
		keep.employments,
		merge.employments,
		keep.party.id,
		merge.party.id,
	);
	const rebind = <E extends PartyContactPoint | PartyAddress>(entry: E): E => {
		const employmentId = entry.employmentId && employmentReplacements.get(entry.employmentId);
		return employmentId ? { ...entry, employmentId } : entry;
	};

	return {
		ok: true,
		party,
		identity,
		roles: mergeRoles(keep.roles, merge.roles, keep.party.id),
		contactPoints: mergeContactPoints(keep.contactPoints.map(rebind), merge.contactPoints.map(rebind), keep.party.id),
		addresses: mergeAddresses(keep.addresses.map(rebind), merge.addresses.map(rebind), keep.party.id),
		employments,
		employmentReplacements,
		facets: mergeFacets(keep.facets, merge.facets, keep.party.id),
		links: mergeLinks(links, keep.party.id, merge.party.id),
	};
}
