import type { ModuleKey, Permission } from './types.ts';

/**
 * Fixed roles of a contact. Stored, filtered and synced as these strings; the labels come from the catalog
 * (`ui.ws.contact_role.<role>`). A role belongs to a module and its rights: who may not see it never gets it.
 */
export const contactRoles = ['client', 'patient', 'payer', 'referrer', 'supplier'] as const;
export type ContactRole = (typeof contactRoles)[number];

export interface ContactRoleAccess {
	/** The module that has to be booked; `null` for every workspace. */
	module: ModuleKey | null;
	/** Needed to see the role: its chip, filter, list and data. */
	see: Permission;
	/** Needed to set and remove it. */
	set: Permission;
	/** Whether having the role is health data (never a campaign audience). */
	health: boolean;
}

/** One line per role: a new role does not compile until it says which module and rights it needs. */
export const contactRoleAccess = {
	client: { module: 'spitex', see: 'spitex.read', set: 'spitex.write', health: true },
	patient: { module: 'physio', see: 'physio.read', set: 'physio.write', health: true },
	payer: { module: 'finance', see: 'finance.read', set: 'finance.write', health: false },
	referrer: { module: null, see: 'contacts.read', set: 'contacts.write', health: false },
	supplier: { module: 'finance', see: 'finance.read', set: 'finance.write', health: false },
} as const satisfies Record<ContactRole, ContactRoleAccess>;

/** For text from outside (URL, import, old data): checks instead of casting. */
export function isContactRole(value: unknown): value is ContactRole {
	return typeof value === 'string' && (contactRoles as readonly string[]).includes(value);
}

/** What the caller may do; `grants` and `booked` come from the session or the server's role and tenant. */
export interface RoleCheck {
	grants(permission: Permission): boolean;
	booked(module: ModuleKey): boolean;
}

function allowed(role: ContactRole, right: Permission, check: RoleCheck) {
	const { module } = contactRoleAccess[role];
	return (module === null || check.booked(module)) && check.grants(right);
}

/** Whether the caller sees a role: the module is booked and the role grants its read right. */
export function canSeeContactRole(role: ContactRole, check: RoleCheck): boolean {
	return allowed(role, contactRoleAccess[role].see, check);
}

/** Whether the caller may set or remove a role: it is visible and the role grants its write right. */
export function canSetContactRole(role: ContactRole, check: RoleCheck): boolean {
	return canSeeContactRole(role, check) && allowed(role, contactRoleAccess[role].set, check);
}

/** The roles the caller sees, in the fixed order. */
export function visibleContactRoles(check: RoleCheck): ContactRole[] {
	return contactRoles.filter((role) => canSeeContactRole(role, check));
}

/** Free-text tags of earlier versions that meant a role; the migration and the demo data turn them into roles. */
export const legacyRoleTags = {
	'Klient:in': 'client',
	'Patient:in': 'patient',
	Kostenträger: 'payer',
} as const satisfies Record<string, ContactRole>;

/** Splits old tags into the roles they meant and the tags that stay. */
export function rolesFromLegacyTags(tags: readonly string[]): { roles: ContactRole[]; tags: string[] } {
	const roles = new Set<ContactRole>();
	const rest: string[] = [];
	for (const tag of tags) {
		const role = (legacyRoleTags as Record<string, ContactRole>)[tag.trim()];
		if (role) roles.add(role);
		else rest.push(tag);
	}
	return { roles: [...roles], tags: rest };
}
