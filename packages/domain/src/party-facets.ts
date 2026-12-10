import { isValidSwissIban } from './qr-bill.ts';
import type { ClientStatus } from './client-status.ts';
import type { FacetId, PartyId, UserId } from './ids.ts';
import { partyRoleAccess, type PartyRoleAccess, type RoleCheck } from './party-roles.ts';
import type { TenantOwned } from './records.ts';

/** Swiss healthcare billing channel modes. */
export const billingModes = ['tiers_garant', 'tiers_payant'] as const;
export type BillingMode = (typeof billingModes)[number];

export function isBillingMode(value: unknown): value is BillingMode {
	return typeof value === 'string' && (billingModes as readonly string[]).includes(value);
}

/** Role-specific attributes for a Spitex client. */
export type ClientFacet = TenantOwned<FacetId> & {
	partyId: PartyId;
	status: ClientStatus;
	ahvNumber: string;
	insuranceNumber: string;
	billingMode: BillingMode | null;
	careLevel: string;
	klvNote: string;
	region: string;
};

/** Role-specific attributes for a Physio patient. */
export type PatientFacet = TenantOwned<FacetId> & {
	partyId: PartyId;
	ahvNumber: string;
	insuranceNumber: string;
	billingMode: BillingMode | null;
	referralNote: string;
};

/** Role-specific attributes for an internal workspace employee. */
export type EmployeeFacet = TenantOwned<FacetId> & {
	partyId: PartyId;
	userId: UserId | null;
	employeeNumber: string;
	jobTitle: string;
	department: string;
	weeklyTargetMinutes: number | null;
	active: boolean;
	/** GLN and ZSR of a therapist, the provider on tariff invoice lines; missing on facets made before. */
	gln?: string;
	zsr?: string;
};

/** Role-specific attributes for a payer or supplier financial party. */
export type FinanceFacet = TenantOwned<FacetId> & {
	partyId: PartyId;
	debtorNumber: string;
	creditorNumber: string;
	iban: string;
	paymentTermDays: number | null;
	vatNumber: string;
	billingMode: BillingMode | null;
};

/** Role-specific attributes for a medical referrer (physician, hospital, etc.). */
export type ReferrerFacet = TenantOwned<FacetId> & {
	partyId: PartyId;
	glnNumber: string;
	zsrNumber: string;
	specialty: string;
	institution: string;
};

/** Composed map of optional facets held by a party. */
export type PartyFacets = {
	client?: ClientFacet;
	patient?: PatientFacet;
	employee?: EmployeeFacet;
	finance?: FinanceFacet;
	referrer?: ReferrerFacet;
};

export type FacetKey = keyof PartyFacets;

export const facetKeys = [
	'client',
	'patient',
	'employee',
	'finance',
	'referrer',
] as const satisfies readonly FacetKey[];

export function isFacetKey(value: unknown): value is FacetKey {
	return typeof value === 'string' && (facetKeys as readonly string[]).includes(value);
}

/** Access requirements for reading and mutating each role facet. */
export const facetAccess = {
	client: partyRoleAccess.client,
	patient: partyRoleAccess.patient,
	employee: partyRoleAccess.employee,
	finance: partyRoleAccess.payer,
	referrer: partyRoleAccess.referrer,
} as const satisfies Record<FacetKey, PartyRoleAccess>;

function facetAllowed(facet: FacetKey, permission: PartyRoleAccess['see'], check: RoleCheck): boolean {
	const { module } = facetAccess[facet];
	return (module === null || check.booked(module)) && check.grants(permission);
}

/** Whether the caller is permitted to read the given facet. */
export function canSeeFacet(facet: FacetKey, check: RoleCheck): boolean {
	return facetAllowed(facet, facetAccess[facet].see, check);
}

/** Whether the caller is permitted to create, update, or remove the given facet. */
export function canSetFacet(facet: FacetKey, check: RoleCheck): boolean {
	return canSeeFacet(facet, check) && facetAllowed(facet, facetAccess[facet].set, check);
}

/** Optional Swiss identifiers as printed on the contact's billing or referral documents. */
export const validFacetIdentifier = {
	iban: (value: string) => value === '' || isValidSwissIban(value),
	vatNumber: (value: string) => value === '' || /^CHE-\d{3}\.\d{3}\.\d{3}(?: (?:MWST|TVA|IVA))?$/u.test(value),
	zsrNumber: (value: string) => value === '' || /^[A-Z]\d{6}$/u.test(value),
	glnNumber(value: string) {
		if (value === '') return true;
		if (!/^7601\d{9}$/u.test(value)) return false;
		let sum = 0;
		for (let i = 0; i < value.length; i++) sum += Number(value[i]) * (i % 2 === 0 ? 1 : 3);
		return sum % 10 === 0;
	},
};
