import type { PartyId } from './ids.ts';
import { computePartyDisplayName, type Party, type PartyIdentity, type PartyKind } from './party.ts';
import { primaryAddress, toAddress, type AddressContext, type PartyAddress } from './party-addresses.ts';
import { primaryContactPoint, type ContactPointContext, type PartyContactPoint } from './party-contact-points.ts';
import type { PartyEmployment } from './party-employments.ts';
import type { PartyFacets } from './party-facets.ts';
import type { PartyRoleEntry } from './party-roles.ts';
import type { Address } from './types.ts';

/** Channel/address resolution purpose for projecting a full `PartyAggregate` onto a `Contactable` port. */
export type ContactablePurpose = 'general' | 'billing' | 'care';

/**
 * Narrow, read-only communication projection shared across modules (mail, calendar, invoices, visits)
 * via composition without inheriting from any base entity class.
 */
export type Contactable = {
	readonly partyId: PartyId;
	readonly kind: PartyKind;
	readonly displayName: string;
	readonly email: string | null;
	readonly phone: string | null;
	readonly mobile: string | null;
	readonly address: Address | null;
};

/** Composed aggregate uniting a party's core identity, roles, typed endpoints, addresses, employments, and facets. */
export type PartyAggregate = {
	party: Party;
	identity: PartyIdentity;
	roles: readonly PartyRoleEntry[];
	contactPoints: readonly PartyContactPoint[];
	addresses: readonly PartyAddress[];
	employments: readonly PartyEmployment[];
	facets: PartyFacets;
};

const contactPointPriority: Record<ContactablePurpose, readonly ContactPointContext[]> = {
	general: ['business', 'private', 'care', 'billing', 'emergency'],
	billing: ['billing', 'business', 'private', 'care', 'emergency'],
	care: ['care', 'private', 'emergency', 'business', 'billing'],
};

const addressPriority: Record<ContactablePurpose, readonly AddressContext[]> = {
	general: ['business', 'private', 'mailing', 'billing', 'care'],
	billing: ['billing', 'business', 'private', 'mailing', 'care'],
	care: ['care', 'private', 'business', 'mailing', 'billing'],
};

/** The records a `Contactable` is read from, so an edit can change the very entry that is shown. */
export type ContactableSources = {
	readonly email: PartyContactPoint | null;
	readonly phone: PartyContactPoint | null;
	readonly mobile: PartyContactPoint | null;
	readonly address: PartyAddress | null;
};

/** Picks the contact points and the address that represent the party for `purpose`. */
export function contactableSources(
	aggregate: Pick<PartyAggregate, 'contactPoints' | 'addresses' | 'employments'>,
	purpose: ContactablePurpose = 'general',
): ContactableSources {
	const pointContexts = contactPointPriority[purpose];
	const primaryEmploymentId = aggregate.employments.find((item) => item.isPrimary)?.id ?? null;
	// At work a person is reached through their main work relationship; for bills and care their own entries count.
	const employmentScope = purpose === 'general' ? primaryEmploymentId : null;
	const point = (channel: 'email' | 'phone' | 'mobile') =>
		primaryContactPoint(aggregate.contactPoints, channel, pointContexts, employmentScope);
	return {
		email: point('email'),
		phone: point('phone'),
		mobile: point('mobile'),
		address: primaryAddress(aggregate.addresses, addressPriority[purpose], employmentScope),
	};
}

/** Adapts a `PartyAggregate` to the `Contactable` port using context priorities matching `purpose`. */
export function toContactable(aggregate: PartyAggregate, purpose: ContactablePurpose = 'general'): Contactable {
	const sources = contactableSources(aggregate, purpose);
	return {
		partyId: aggregate.party.id,
		kind: aggregate.party.kind,
		displayName: computePartyDisplayName(aggregate.identity) || aggregate.party.displayName,
		email: sources.email?.value ?? null,
		phone: sources.phone?.value ?? null,
		mobile: sources.mobile?.value ?? null,
		address: sources.address ? toAddress(sources.address) : null,
	};
}

/** Returns the primary phone number or falls back to mobile when no landline phone is recorded. */
export function bestPhone(contactable: Pick<Contactable, 'phone' | 'mobile'>): string | null {
	return contactable.phone ?? contactable.mobile;
}
