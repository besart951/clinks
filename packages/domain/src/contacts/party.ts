import type { LabelId, PartyId } from '../shared/ids.ts';
import type { ContactLanguage, NewsletterStatus } from './contacts.ts';
import type { CalendarDate, TenantOwned, Timestamp } from '../shared/records.ts';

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

/** Kinds whose appointments are about one person: they are listed by that person, not by what happens. */
const personalKinds = new Set(['physio', 'spitex']);

/**
 * How an appointment is listed: a treatment or visit by the person it is for, then the service and the activity
 * («Anna Meier» · «Grundpflege · Morgentoilette»); a meeting by its own title, then the person it concerns.
 */
export function appointmentHeading(
	visit: { kind: string; title: string },
	displayName?: string | null,
	service?: string | null,
): { name: string; detail: string | null } {
	const person = displayName?.trim() ?? '';
	const personal = Boolean(person) && personalKinds.has(visit.kind);
	const name = personal ? person : visit.title;
	const parts = (personal ? [service, visit.title] : [person, service])
		.map((part) => part?.trim() ?? '')
		.filter((part, index, all) => part && part !== name && all.indexOf(part) === index);
	return { name, detail: parts.length ? parts.join(' · ') : null };
}

/** The heading as one line: «Anna Meier · Grundpflege». */
export function partyVisitLabel(
	visit: { kind: string; title: string },
	displayName?: string | null,
	service?: string | null,
): string {
	const { name, detail } = appointmentHeading(visit, displayName, service);
	return detail ? `${name} · ${detail}` : name;
}
