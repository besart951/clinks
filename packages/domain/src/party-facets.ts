import type { ClientStatus } from './client-status.ts';
import type { FacetId, PartyId, UserId } from './ids.ts';
import { partyRoleAccess, type PartyRoleAccess, type RoleCheck } from './party-roles.ts';
import type { TenantOwned } from './types.ts';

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
