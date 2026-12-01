import { defaultClientStatus, type ClientStatus } from '@clinks/domain/client-status';
import type { PartyId } from '@clinks/domain/ids';
import { canSeePartyRole, canSetPartyRole, visiblePartyRoles, type PartyRole } from '@clinks/domain/party-roles';
import type { ProductTranslationKey } from '@clinks/i18n-types';
import { loadPartyViews, sessionRoleCheck, type PartyView } from '../../data/parties.ts';
import type { Workspace } from '../../workspace.svelte.ts';

/** The label of each role; a new role does not compile until it has one in the catalog. */
export const contactRoleLabels = {
	client: 'ui.ws.contact_role.client',
	patient: 'ui.ws.contact_role.patient',
	employee: 'ui.ws.contact_role.employee',
	payer: 'ui.ws.contact_role.payer',
	referrer: 'ui.ws.contact_role.referrer',
	supplier: 'ui.ws.contact_role.supplier',
} as const satisfies Record<PartyRole, ProductTranslationKey>;

export function visibleRoles(workspace: Workspace): PartyRole[] {
	return visiblePartyRoles(sessionRoleCheck(workspace));
}

export function canSetRole(workspace: Workspace, role: PartyRole): boolean {
	return canSetPartyRole(role, sessionRoleCheck(workspace));
}

export function canSeeRole(workspace: Workspace, role: PartyRole): boolean {
	return canSeePartyRole(role, sessionRoleCheck(workspace));
}

/** The roles a party holds, as far as the caller sees them. */
export function rolesOf(view: PartyView): PartyRole[] {
	return view.aggregate.roles.map((entry) => entry.role);
}

/** In the directory only as a member of the team: not a contact from outside. */
export function teamOnly(view: PartyView): boolean {
	const roles = rolesOf(view);
	return roles.length > 0 && roles.every((role) => role === 'employee');
}

/** The active parties with a role, e.g. the Spitex clients; only works for a role the caller may see. */
export function partiesWithRole(workspace: Workspace, role: PartyRole): Promise<PartyView[]> {
	return loadPartyViews(workspace, (party) => !party.archived).then((views) =>
		views.filter((view) => rolesOf(view).includes(role)),
	);
}

/** A client's status, from the client role (`null` for clients from before statuses: active). */
export function clientStatusOf(view: PartyView): ClientStatus {
	return view.aggregate.roles.find((entry) => entry.role === 'client')?.status ?? defaultClientStatus;
}

/** Sets a client's status on their client role, read now so a second change follows the first; `null` without the role. */
export async function setClientStatus(workspace: Workspace, partyId: PartyId, status: ClientStatus) {
	const api = workspace.api.partyRoles;
	const [entry] = await api.list((row) => row.partyId === partyId && row.role === 'client');
	if (!entry) return null;
	return workspace.patch(api, entry, { status }, workspace.t('ui.ws.client_status.title'));
}

/**
 * Brings a party's roles to `wanted`, touching only the roles the caller may set: a role they cannot see or set
 * stays as it is.
 */
export async function saveRoles(workspace: Workspace, partyId: PartyId, wanted: readonly PartyRole[]) {
	const api = workspace.api.partyRoles;
	const current = await api.list((entry) => entry.partyId === partyId);
	for (const entry of current)
		if (!wanted.includes(entry.role) && canSetRole(workspace, entry.role)) await api.remove(entry.id);
	for (const role of wanted)
		if (!current.some((entry) => entry.role === role) && canSetRole(workspace, role))
			// A new client starts as active; the status is changed on the client's page.
			await api.create({ partyId, role, status: role === 'client' ? defaultClientStatus : null });
}
