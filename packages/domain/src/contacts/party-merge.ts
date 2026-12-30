import type { EmploymentId, LabelId } from '../shared/ids.ts';
import type { LabelGroup } from './contact-labels.ts';
import { uniteLabels } from './contact-labels.ts';
import type { NewsletterStatus } from './contacts.ts';
import { mergeEmployments } from './merge/employments.ts';
import { mergeAddresses, mergeContactPoints } from './merge/entries.ts';
import { mergeFacets } from './merge/facets.ts';
import { mergeNotes, pickText } from './merge/fields.ts';
import { type PartyAddress } from './party-addresses.ts';
import { type PartyContactPoint } from './party-contact-points.ts';
import type { PartyAggregate } from './party-contactable.ts';
import { type PartyEmployment } from './party-employments.ts';
import type { PartyFacets } from './party-facets.ts';
import type { PartyLink } from './party-links.ts';
import { partyLinkKey } from './party-links.ts';
import type { PartyRoleEntry } from './party-roles.ts';
import { computePartyDisplayName, type Party, type PartyIdentity } from './party.ts';
export { reboundEmploymentEntries } from './merge/employments.ts';

export type PartyMergeFailureReason = 'same_party' | 'kind_mismatch' | 'different_employees';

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

function mergeLinks(links: readonly PartyLink[], keepPartyId: Party['id'], mergePartyId: Party['id']): PartyLink[] {
	const result: PartyLink[] = [];
	const seen = new Set<string>();

	for (const link of links) {
		const partyId = link.partyId === mergePartyId ? keepPartyId : link.partyId;
		const linkedPartyId = link.linkedPartyId === mergePartyId ? keepPartyId : link.linkedPartyId;
		if (partyId === linkedPartyId) continue;

		const key = partyLinkKey({ ...link, partyId, linkedPartyId });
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
	const keepUser = keep.facets.employee?.userId;
	const mergeUser = merge.facets.employee?.userId;
	if (keepUser && mergeUser && keepUser !== mergeUser) return { ok: false, reason: 'different_employees' };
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
