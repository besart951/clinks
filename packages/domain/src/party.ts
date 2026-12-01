import type { LabelId, PartyId } from './ids.ts';
import type { CalendarDate, ContactLanguage, NewsletterStatus, TenantOwned, Timestamp } from './types.ts';

/** Supported kinds of a party in the directory: a natural person or a legal organization. */
export const partyKinds = ['person', 'organization'] as const;
export type PartyKind = (typeof partyKinds)[number];

export function isPartyKind(value: unknown): value is PartyKind {
	return typeof value === 'string' && (partyKinds as readonly string[]).includes(value);
}

/**
 * Core directory identity shared across all roles and modules.
 * Specialized person, organization, contact-point, address and role attributes live in composed records.
 */
export type Party = TenantOwned<PartyId> & {
	kind: PartyKind;
	displayName: string;
	language: ContactLanguage | null;
	notes: string;
	labels: LabelId[];
	newsletter?: NewsletterStatus;
	newsletterEmail?: string | null;
	newsletterConsentAt: Timestamp | null;
	reminders: boolean;
	archived: boolean;
};

/** Identifying attributes for a natural person party (`kind === 'person'`). */
export type PersonProfile = TenantOwned<PartyId> & {
	partyId: PartyId;
	firstName: string;
	lastName: string;
	salutation: string;
	title: string;
	birthday: CalendarDate | null;
	gender: string;
};

/** Identifying attributes for an organization party (`kind === 'organization'`). */
export type OrganizationProfile = TenantOwned<PartyId> & {
	partyId: PartyId;
	name: string;
	legalForm: string;
	uidNumber: string;
	vatNumber: string;
	industry: string;
};

/** Discriminated identity payload composed onto a `PartyAggregate`. */
export type PartyIdentity =
	{ kind: 'person'; person: PersonProfile } | { kind: 'organization'; organization: OrganizationProfile };

/** What a party's name is derived from: the name fields of its profile. */
export type PartyNameSource =
	| { kind: 'person'; person: Pick<PersonProfile, 'firstName' | 'lastName'> }
	| { kind: 'organization'; organization: Pick<OrganizationProfile, 'name'> };

/** Derives the canonical display name from a person's or organization's identity profile. */
export function computePartyDisplayName(identity: PartyNameSource): string {
	if (identity.kind === 'organization') {
		return identity.organization.name.trim();
	}
	return `${identity.person.firstName} ${identity.person.lastName}`.trim();
}

/** Formats a visit label combining the party's display name with the planned activity title when distinct. */
export function partyVisitLabel(visit: { kind: string; title: string }, displayName?: string | null): string {
	const name = displayName && visit.kind === 'spitex' ? displayName.trim() : '';
	return name && name !== visit.title ? `${name} · ${visit.title}` : visit.title;
}
