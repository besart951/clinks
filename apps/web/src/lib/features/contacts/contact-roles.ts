import { defaultClientStatus, type ClientStatus } from '@clinks/domain/client-status';
import type { PartyId } from '@clinks/domain/ids';
import { canSeePartyRole, canSetPartyRole, visiblePartyRoles, type PartyRole } from '@clinks/domain/party-roles';
import type { ProductTranslationKey } from '@clinks/i18n-types';
import type { PartyReader } from '../../data/parties/directory.ts';
import { loadPartyViews, sessionRoleCheck, type PartyView } from '../../data/parties/directory.ts';
import type { ContactRoles } from '../../data/parties/role-changes.ts';
import type { Workspace } from '../../workspace-context.ts';

type RoleAccess = Pick<PartyReader, 'session'>;
type RoleStore = { readonly api: Pick<Workspace['api'], 'partyRoles'> };

/** The label of each role; a new role does not compile until it has one in the catalog. */
export const contactRoleLabels = {
	client: 'ui.ws.contact_role.client',
	patient: 'ui.ws.contact_role.patient',
	employee: 'ui.ws.contact_role.employee',
	payer: 'ui.ws.contact_role.payer',
	referrer: 'ui.ws.contact_role.referrer',
	supplier: 'ui.ws.contact_role.supplier',
} as const satisfies Record<PartyRole, ProductTranslationKey>;

export function visibleRoles(workspace: RoleAccess): PartyRole[] {
	return visiblePartyRoles(sessionRoleCheck(workspace));
}

export function canSetRole(workspace: RoleAccess, role: PartyRole): boolean {
	return canSetPartyRole(role, sessionRoleCheck(workspace));
}

export function canSeeRole(workspace: RoleAccess, role: PartyRole): boolean {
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
export function partiesWithRole(workspace: PartyReader, role: PartyRole): Promise<PartyView[]> {
	return loadPartyViews(workspace, (party) => !party.archived).then((views) =>
		views.filter((view) => rolesOf(view).includes(role)),
	);
}

/** Until a reassigned role has synced, a null status inherits the existing file. */
export function clientStatusOf(view: PartyView): ClientStatus {
	return (
		view.aggregate.roles.find((entry) => entry.role === 'client')?.status ??
		view.aggregate.facets.client?.status ??
		defaultClientStatus
	);
}

/** Sets a client's status on their client role, read now so a second change follows the first; `null` without the role. */
export async function setClientStatus(
	workspace: RoleStore & Pick<Workspace, 'patch' | 't'>,
	partyId: PartyId,
	status: ClientStatus,
) {
	const api = workspace.api.partyRoles;
	const [entry] = await api.list((row) => row.partyId === partyId && row.role === 'client');
	if (!entry) return null;
	return workspace.patch(api, entry, { status }, workspace.t('ui.ws.client_status.title'));
}

/** Only roles changed in this form may be added or removed. Unseen roles are preserved. */
export function roleChanges(
	workspace: RoleAccess,
	original: PartyView | null,
	wanted: readonly PartyRole[],
): ContactRoles {
	const current = original?.aggregate.roles ?? [];
	return {
		add: wanted.filter((role) => !current.some((entry) => entry.role === role) && canSetRole(workspace, role)),
		remove: current.filter((row) => !wanted.includes(row.role) && canSetRole(workspace, row.role)),
	};
}
