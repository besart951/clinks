import type { MergePartiesResponse } from '@clinks/contracts/parties';
import type { PartyId } from '@clinks/domain/ids';
import type { ModuleKey, Permission } from '@clinks/domain/modules';
import type { Party, PartyIdentity } from '@clinks/domain/party';
import { normalizeContactPointValue } from '@clinks/domain/party-contact-points';
import type { Contactable, PartyAggregate } from '@clinks/domain/party-contactable';
import { toContactable } from '@clinks/domain/party-contactable';
import {
	canSeeFacet,
	type ClientFacet,
	type EmployeeFacet,
	type FinanceFacet,
	type PatientFacet,
	type ReferrerFacet,
} from '@clinks/domain/party-facets';
import type { RoleCheck } from '@clinks/domain/party-roles';
import type { TableName } from '../database.ts';
import type { ApiRequests } from '../http.ts';
import type { ListQueries, WorkspaceApi } from '../workspace-api.ts';
import { assemblePartyAggregates, type PartyCollectionParts } from './aggregate.ts';
/** Reactive tables watched by party list and detail resources. */
export const partyTableNames = [
	'parties',
	'partyPeople',
	'partyOrganizations',
	'partyEmployments',
	'partyContactPoints',
	'partyAddresses',
	'partyRoles',
	'clientFacets',
	'patientFacets',
	'employeeFacets',
	'financeFacets',
	'referrerFacets',
] as const satisfies readonly TableName[];

/**
 * A party as the screens read it: the record, its composed parts and how to reach it for a purpose. Other modules
 * (calendar, mail, finance, visits) only need `id`, `name` and one of the `Contactable` projections.
 */
export type PartyView = {
	readonly id: PartyId;
	/** The name from the profile, also before the server has saved it on the party. */
	readonly name: string;
	/** What lists sort by: the family name first for a person. */
	readonly sortName: string;
	readonly party: Party;
	readonly aggregate: PartyAggregate;
	readonly contactable: Contactable;
	readonly billing: Contactable;
	readonly care: Contactable;
};

function sortNameOf(identity: PartyIdentity): string {
	return identity.kind === 'organization'
		? identity.organization.name.trim()
		: `${identity.person.lastName} ${identity.person.firstName}`.trim();
}

/** Composes the read view of a `PartyAggregate`. */
export function toPartyView(aggregate: PartyAggregate): PartyView {
	const contactable = toContactable(aggregate, 'general');
	return {
		id: aggregate.party.id,
		name: contactable.displayName,
		sortName: sortNameOf(aggregate.identity),
		party: aggregate.party,
		aggregate,
		contactable,
		billing: toContactable(aggregate, 'billing'),
		care: toContactable(aggregate, 'care'),
	};
}

/** Orders parties by name, as lists and pickers show them. */
export function byPartyName(left: PartyView, right: PartyView): number {
	return left.sortName.localeCompare(right.sortName, 'de');
}

/** Every e-mail address of a party, lower-cased, e.g. to find the mails exchanged with it. */
export function partyEmails(view: PartyView): string[] {
	return view.aggregate.contactPoints
		.filter((point) => point.channel === 'email' && point.value.trim() !== '')
		.map((point) => normalizeContactPointValue('email', point.value));
}

async function emptyList<T>(): Promise<T[]> {
	return [];
}

/** Who is signed in, as the loaders and role checks need it: a workspace passes itself. */
export interface PartyReader {
	api: ListQueries<(typeof partyTableNames)[number]> & {
		parties: Pick<WorkspaceApi['parties'], 'get'>;
	};
	session: { can(permission: Permission): boolean; hasModule(module: ModuleKey): boolean };
}

/** What the signed-in person may do with roles and facets: their rights and the booked modules. */
export function sessionRoleCheck({ session }: Pick<PartyReader, 'session'>): RoleCheck {
	return {
		grants: (permission) => session.can(permission),
		booked: (module) => session.hasModule(module),
	};
}

/** Both queries apply the same visibility rules. A single record limits every repository at the source. */
async function loadParts(workspace: PartyReader, partyId?: PartyId): Promise<PartyCollectionParts> {
	const { api } = workspace;
	const check = sessionRoleCheck(workspace);
	const forParty = partyId ? (row: { partyId: PartyId }) => row.partyId === partyId : undefined;
	const [
		people,
		organizations,
		employments,
		contactPoints,
		addresses,
		roles,
		clientFacets,
		patientFacets,
		employeeFacets,
		financeFacets,
		referrerFacets,
	] = await Promise.all([
		api.partyPeople.list(forParty),
		api.partyOrganizations.list(forParty),
		api.partyEmployments.list(
			partyId ? (row) => row.personPartyId === partyId || row.organizationPartyId === partyId : undefined,
		),
		api.partyContactPoints.list(forParty),
		api.partyAddresses.list(forParty),
		api.partyRoles.list(forParty),
		canSeeFacet('client', check) ? api.clientFacets.list(forParty) : emptyList<ClientFacet>(),
		canSeeFacet('patient', check) ? api.patientFacets.list(forParty) : emptyList<PatientFacet>(),
		canSeeFacet('employee', check) ? api.employeeFacets.list(forParty) : emptyList<EmployeeFacet>(),
		canSeeFacet('finance', check) ? api.financeFacets.list(forParty) : emptyList<FinanceFacet>(),
		canSeeFacet('referrer', check) ? api.referrerFacets.list(forParty) : emptyList<ReferrerFacet>(),
	]);
	return {
		people,
		organizations,
		employments,
		contactPoints,
		addresses,
		roles,
		clientFacets,
		patientFacets,
		employeeFacets,
		financeFacets,
		referrerFacets,
	};
}

export async function loadPartyViews(workspace: PartyReader, where?: (party: Party) => boolean): Promise<PartyView[]> {
	const [parties, parts] = await Promise.all([workspace.api.parties.list(where), loadParts(workspace)]);
	return assemblePartyAggregates(parties, parts).map(toPartyView);
}
export async function loadPartyView(workspace: PartyReader, partyId: PartyId): Promise<PartyView> {
	const [party, parts] = await Promise.all([workspace.api.parties.get(partyId), loadParts(workspace, partyId)]);
	return toPartyView(assemblePartyAggregates([party], parts)[0]);
}

/** Merges `mergeId` into `keepId`: `remotePartyMerge` on the API, the demo's own in the browser. */
export type PartyMerge = (keepId: PartyId, mergeId: PartyId) => Promise<MergePartiesResponse>;

/** The server merges atomically; the edits saved on this device are uploaded first. */
export function remotePartyMerge(client: ApiRequests, sync: () => { uploaded(): Promise<void> } | null): PartyMerge {
	return async (keepId, mergeId) => {
		await sync()?.uploaded();
		return client.request<MergePartiesResponse>('POST', '/parties/merge', { keepId, mergeId });
	};
}
