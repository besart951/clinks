import { defaultClientStatus, type ClientStatus } from '@clinks/domain/client-status';
import {
	canSeeContactRole,
	canSetContactRole,
	visibleContactRoles,
	type ContactRole,
	type RoleCheck,
} from '@clinks/domain/contact-roles';
import type { ContactId } from '@clinks/domain/ids';
import type { Contact, ContactRoleEntry } from '@clinks/domain/types';
import type { ProductTranslationKey } from '@clinks/i18n-types';
import type { Workspace } from '../../workspace.svelte.ts';

/** The label of each role; a new role does not compile until it has one in the catalog. */
export const contactRoleLabels = {
	client: 'ui.ws.contact_role.client',
	patient: 'ui.ws.contact_role.patient',
	payer: 'ui.ws.contact_role.payer',
	referrer: 'ui.ws.contact_role.referrer',
	supplier: 'ui.ws.contact_role.supplier',
} as const satisfies Record<ContactRole, ProductTranslationKey>;

/** What the signed-in person may do with roles: their role's rights and the workspace's booked modules. */
export function sessionRoleCheck(workspace: Workspace): RoleCheck {
	return {
		grants: (permission) => workspace.session.can(permission),
		booked: (module) => workspace.session.hasModule(module),
	};
}

export function visibleRoles(workspace: Workspace): ContactRole[] {
	return visibleContactRoles(sessionRoleCheck(workspace));
}

export function canSetRole(workspace: Workspace, role: ContactRole): boolean {
	return canSetContactRole(role, sessionRoleCheck(workspace));
}

export function canSeeRole(workspace: Workspace, role: ContactRole): boolean {
	return canSeeContactRole(role, sessionRoleCheck(workspace));
}

/** The visible roles of each contact, by contact id. */
export function rolesByContact(entries: readonly ContactRoleEntry[]): Map<ContactId, ContactRole[]> {
	const roles = new Map<ContactId, ContactRole[]>();
	for (const entry of entries) roles.set(entry.contactId, [...(roles.get(entry.contactId) ?? []), entry.role]);
	return roles;
}

/** The active contacts with a role, e.g. the Spitex clients; only works for a role the caller may see. */
export async function contactsWithRole(workspace: Workspace, role: ContactRole): Promise<Contact[]> {
	const ids = new Set(
		(await workspace.api.contactRoles.list((entry) => entry.role === role)).map((entry) => entry.contactId),
	);
	return workspace.api.contacts.list((contact) => ids.has(contact.id) && !contact.archived);
}

/**
 * Brings a contact's roles to `wanted`, touching only the roles the caller may set: a role they cannot see or set
 * stays as it is.
 */
/** The status of each client the caller sees (`null` for clients from before statuses: active). */
export async function clientStatusesById(workspace: Workspace): Promise<Map<ContactId, ClientStatus | null>> {
	const entries = await workspace.api.contactRoles.list((entry) => entry.role === 'client');
	return new Map(entries.map((entry) => [entry.contactId, entry.status ?? null]));
}

/** Sets a client's status on their client role. */
export async function setClientStatus(workspace: Workspace, contactId: ContactId, status: ClientStatus) {
	const api = workspace.api.contactRoles;
	const [entry] = await api.list((row) => row.contactId === contactId && row.role === 'client');
	if (!entry) return null;
	return workspace.patch(api, entry, { status }, workspace.t('ui.ws.client_status.title'));
}

export async function saveRoles(workspace: Workspace, contactId: ContactId, wanted: readonly ContactRole[]) {
	const api = workspace.api.contactRoles;
	const current = await api.list((entry) => entry.contactId === contactId);
	for (const entry of current)
		if (!wanted.includes(entry.role) && canSetRole(workspace, entry.role)) await api.remove(entry.id);
	for (const role of wanted)
		if (!current.some((entry) => entry.role === role) && canSetRole(workspace, role))
			// A new client starts as active; the status is changed on the client's page.
			await api.create({ contactId, role, status: role === 'client' ? defaultClientStatus : null });
}
