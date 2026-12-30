import { defaultClientStatus } from '@clinks/domain/client-status';
import { newId, type PartyId, type PartyRoleId } from '@clinks/domain/ids';
import type { PartyRole, PartyRoleEntry } from '@clinks/domain/party-roles';
import type { ContactTables } from '../contact-write.ts';

export type ContactRoles = { add: readonly PartyRole[]; remove: readonly PartyRoleEntry[] };
export const unchangedRoles: ContactRoles = { add: [], remove: [] };

export function changedRoles(change: ContactRoles) {
	return [...change.add, ...change.remove.map((entry) => entry.role)];
}

export function roleWrites<Write>(
	store: ContactTables<Write>['roles'],
	partyId: PartyId,
	change: ContactRoles,
	party: 'new' | 'existing',
): Write[] {
	return [
		...change.remove.map((row) => store.prepareRemove(row.id, row.revision)),
		// A null status lets the server inherit the current care file, even after offline edits.
		...change.add.map((role) =>
			store.prepareCreate(
				{ partyId, role, status: role === 'client' && party === 'new' ? defaultClientStatus : null },
				newId<PartyRoleId>(),
			),
		),
	];
}
