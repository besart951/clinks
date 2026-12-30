import type { EmploymentId, PartyAddressId, PartyId } from '../shared/ids.ts';
import type { TenantOwned } from '../shared/records.ts';
import type { Address } from '../shared/address.ts';

export const addressContexts = ['private', 'business', 'billing', 'care', 'mailing'] as const;
export type AddressContext = (typeof addressContexts)[number];

/** A structured postal address attached to a party and optionally scoped to an employment relation. */
export type PartyAddress = TenantOwned<PartyAddressId> & {
	partyId: PartyId;
	context: AddressContext;
	employmentId: EmploymentId | null;
	street: string;
	houseNumber: string;
	zip: string;
	city: string;
	country: string;
	extra: string;
	/** Origin of an additional address, excluded from the postal address. */
	label?: string;
	isPrimary: boolean;
};

export function isAddressContext(value: unknown): value is AddressContext {
	return typeof value === 'string' && (addressContexts as readonly string[]).includes(value);
}

/** Projects a rich `PartyAddress` down to the core structured `Address` value object (e.g. for QR bills). */
export function toAddress(address: Address): Address {
	return {
		street: address.street,
		houseNumber: address.houseNumber,
		zip: address.zip,
		city: address.city,
		...(address.country ? { country: address.country } : {}),
		...(address.extra ? { extra: address.extra } : {}),
	};
}

function hasAddressContent(address: Pick<PartyAddress, 'street' | 'zip' | 'city'>): boolean {
	return Boolean(address.street.trim() || address.zip.trim() || address.city.trim());
}

type PartyAddressScope = Pick<PartyAddress, 'context' | 'employmentId'>;

/** One main entry per context and work relationship, as the database keeps it. */
export function addressScope(address: PartyAddressScope): string {
	return `${address.context}|${address.employmentId ?? ''}`;
}

export function sameAddressPrimaryScope(a: PartyAddress, b: PartyAddress) {
	return a.tenantId === b.tenantId && a.partyId === b.partyId && addressScope(a) === addressScope(b);
}

/** Selects the best address according to `preferredContexts`, preferring `isPrimary` entries first. */
export function primaryAddress(
	addresses: readonly PartyAddress[],
	preferredContexts: readonly AddressContext[],
	employmentId: EmploymentId | null = null,
): PartyAddress | null {
	const populated = addresses.filter(hasAddressContent);
	if (populated.length === 0) return null;

	const pickBest = (pool: readonly PartyAddress[]) => pool.find((item) => item.isPrimary) ?? pool[0] ?? null;

	if (employmentId !== null) {
		const forEmployment = populated.filter((item) => item.employmentId === employmentId);
		const match = pickBest(forEmployment);
		if (match) return match;
	}

	for (const context of preferredContexts) {
		const inContext = populated.filter((item) => item.context === context);
		const match = pickBest(inContext);
		if (match) return match;
	}

	return pickBest(populated);
}

/** Upserts `next` and demotes any conflicting `isPrimary` address sharing `(tenantId, partyId, context, employmentId)`. */
export function enforceSinglePrimaryAddress(addresses: readonly PartyAddress[], next: PartyAddress): PartyAddress[] {
	const others = addresses.filter((address) => address.id !== next.id);
	const adjusted = next.isPrimary
		? others.map((address) =>
				sameAddressPrimaryScope(address, next) && address.isPrimary ? { ...address, isPrimary: false } : address,
			)
		: others;
	return [...adjusted, next];
}
