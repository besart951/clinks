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

/** Adapts a `PartyAggregate` to the `Contactable` port using context priorities matching `purpose`. */
export function toContactable(aggregate: PartyAggregate, purpose: ContactablePurpose = 'general'): Contactable {
	const pointContexts = contactPointPriority[purpose];
	const addrContexts = addressPriority[purpose];
	const primaryEmploymentId = aggregate.employments.find((item) => item.isPrimary)?.id ?? null;
	const employmentScope = purpose === 'care' ? null : primaryEmploymentId;

	const derivedName = computePartyDisplayName(aggregate.identity);
	const displayName = derivedName || aggregate.party.displayName;
	const email = primaryContactPoint(aggregate.contactPoints, 'email', pointContexts, employmentScope)?.value ?? null;
	const phone = primaryContactPoint(aggregate.contactPoints, 'phone', pointContexts, employmentScope)?.value ?? null;
	const mobile = primaryContactPoint(aggregate.contactPoints, 'mobile', pointContexts, employmentScope)?.value ?? null;
	const chosenAddress = primaryAddress(aggregate.addresses, addrContexts, employmentScope);

	return {
		partyId: aggregate.party.id,
		kind: aggregate.party.kind,
		displayName,
		email,
		phone,
		mobile,
		address: chosenAddress ? toAddress(chosenAddress) : null,
	};
}

/** Returns the primary phone number or falls back to mobile when no landline phone is recorded. */
export function bestPhone(contactable: Pick<Contactable, 'phone' | 'mobile'>): string | null {
	return contactable.phone ?? contactable.mobile;
}
