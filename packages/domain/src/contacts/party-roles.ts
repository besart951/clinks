import type { ClientStatus } from './client-status.ts';
import type { PartyId, PartyRoleId } from '../shared/ids.ts';
import type { ModuleKey, Permission } from '../access/modules.ts';
import type { TenantOwned } from '../shared/records.ts';

/**
 * Fixed roles a party can hold concurrently in a workspace. A role is gated by its module and permissions,
 * and additional domain fields live in its dedicated facet record rather than on `Party`.
 */
export const partyRoles = ['client', 'patient', 'employee', 'payer', 'referrer', 'supplier'] as const;
export type PartyRole = (typeof partyRoles)[number];

export type PartyRoleAccess = {
	/** The module that must be booked; `null` for core workspace roles. */
	module: ModuleKey | null;
	/** Permission needed to see the role, its chip, filter, list and facet data. */
	see: Permission;
	/** Permission needed to assign or remove the role and edit its facet. */
	set: Permission;
	/** Whether holding this role counts as protected health data (excluded from marketing campaigns). */
	health: boolean;
};

/** Exhaustive access matrix for every party role. */
export const partyRoleAccess = {
	client: { module: 'spitex', see: 'spitex.read', set: 'spitex.write', health: true },
	patient: { module: 'physio', see: 'physio.read', set: 'physio.write', health: true },
	employee: { module: null, see: 'contacts.read', set: 'team.manage', health: false },
	payer: { module: 'finance', see: 'finance.read', set: 'finance.write', health: false },
	referrer: { module: null, see: 'contacts.read', set: 'contacts.write', health: false },
	supplier: { module: 'finance', see: 'finance.read', set: 'finance.write', health: false },
} as const satisfies Record<PartyRole, PartyRoleAccess>;

export type PartyRoleEntry = TenantOwned<PartyRoleId> & {
	partyId: PartyId;
	role: PartyRole;
	/** Only meaningful for the `client` role; `null` for other roles. */
	status: ClientStatus | null;
};

/** Minimal authorization port checked when evaluating role and facet visibility. */
export type RoleCheck = {
	grants(permission: Permission): boolean;
	booked(module: ModuleKey): boolean;
};

export function isPartyRole(value: unknown): value is PartyRole {
	return typeof value === 'string' && (partyRoles as readonly string[]).includes(value);
}

function roleAllowed(role: PartyRole, permission: Permission, check: RoleCheck): boolean {
	const { module } = partyRoleAccess[role];
	return (module === null || check.booked(module)) && check.grants(permission);
}

/** Whether the caller may view a given role and its associated facet data. */
export function canSeePartyRole(role: PartyRole, check: RoleCheck): boolean {
	return roleAllowed(role, partyRoleAccess[role].see, check);
}

/** Whether the caller may assign, modify, or remove a given role. */
export function canSetPartyRole(role: PartyRole, check: RoleCheck): boolean {
	return canSeePartyRole(role, check) && roleAllowed(role, partyRoleAccess[role].set, check);
}

/** All party roles visible to the caller in canonical order. */
export function visiblePartyRoles(check: RoleCheck): PartyRole[] {
	return partyRoles.filter((role) => canSeePartyRole(role, check));
}

/** A role is assigned or removed as a whole. Only a client's status can change in place. */
export function canEditRoleStatus(role: unknown, fields: readonly string[], check: RoleCheck): boolean {
	return role === 'client' && fields.every((key) => key === 'status') && canSetPartyRole('client', check);
}
