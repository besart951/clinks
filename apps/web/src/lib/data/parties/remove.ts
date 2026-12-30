import type { Repository, VersionedRecord } from '@clinks/contracts/repository';
import { canSetFacet } from '@clinks/domain/party-facets';
import { canSetPartyRole, type RoleCheck } from '@clinks/domain/party-roles';
import type { PartyView } from './directory.ts';
import type { WorkspaceApi } from '../workspace-api.ts';

/** Puts a record back that left with its party: the copy still on this device goes first, then the saved one. */
function restorable<Row extends VersionedRecord>(
	repository: Pick<Repository<Row>, 'remove' | 'restore'>,
	rows: readonly Row[],
): (() => Promise<void>)[] {
	return rows.map((row) => async () => {
		await repository.remove(row.id).catch(() => undefined);
		await repository.restore(row);
	});
}

export type PartyRestoration = Pick<
	WorkspaceApi,
	| 'parties'
	| 'partyPeople'
	| 'partyOrganizations'
	| 'partyContactPoints'
	| 'partyAddresses'
	| 'partyEmployments'
	| 'partyRoles'
	| 'partyLinks'
	| 'clientFacets'
	| 'patientFacets'
	| 'employeeFacets'
	| 'financeFacets'
	| 'referrerFacets'
>;

/**
 * Removes a party; the server removes what belongs to it in the same step, or refuses when invoices or a clinical
 * record still name it. Returns how to put the party back with the parts the caller may write.
 */
export async function removeParty(
	api: PartyRestoration,
	view: PartyView,
	check: RoleCheck,
): Promise<() => Promise<void>> {
	const { party, aggregate } = view;
	const { identity, facets } = aggregate;
	const links = await api.partyLinks.list((link) => link.partyId === party.id || link.linkedPartyId === party.id);
	const profile =
		identity.kind === 'person'
			? restorable(api.partyPeople, [identity.person])
			: restorable(api.partyOrganizations, [identity.organization]);
	const employments = restorable(api.partyEmployments, aggregate.employments);
	const parts = [
		...restorable(api.partyContactPoints, aggregate.contactPoints),
		...restorable(api.partyAddresses, aggregate.addresses),
		...restorable(
			api.partyLinks,
			links.filter((link) => link.role === null || canSetPartyRole(link.role, check)),
		),
		...restorable(
			api.partyRoles,
			aggregate.roles.filter((entry) => canSetPartyRole(entry.role, check)),
		),
		...(facets.client && canSetFacet('client', check) ? restorable(api.clientFacets, [facets.client]) : []),
		...(facets.patient && canSetFacet('patient', check) ? restorable(api.patientFacets, [facets.patient]) : []),
		...(facets.employee && canSetFacet('employee', check) ? restorable(api.employeeFacets, [facets.employee]) : []),
		...(facets.finance && canSetFacet('finance', check) ? restorable(api.financeFacets, [facets.finance]) : []),
		...(facets.referrer && canSetFacet('referrer', check) ? restorable(api.referrerFacets, [facets.referrer]) : []),
	];
	await api.parties.remove(party.id);
	return async () => {
		await api.parties.restore(party);
		for (const restore of profile) await restore();
		// Scoped endpoints reference their employment: complete the parent writes before queuing those children.
		await Promise.all(employments.map((restore) => restore()));
		await Promise.all(parts.map((restore) => restore()));
	};
}
