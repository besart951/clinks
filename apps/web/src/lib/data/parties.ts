import type { MergePartiesResponse } from '@clinks/contracts/parties';
import type { PartyId, TenantId } from '@clinks/domain/ids';
import type { OrganizationProfile, Party, PartyIdentity, PersonProfile } from '@clinks/domain/party';
import type { PartyAddress } from '@clinks/domain/party-addresses';
import type { Contactable, PartyAggregate } from '@clinks/domain/party-contactable';
import { toContactable } from '@clinks/domain/party-contactable';
import { normalizeContactPointValue, type PartyContactPoint } from '@clinks/domain/party-contact-points';
import type { PartyEmployment } from '@clinks/domain/party-employments';
import {
	canSeeFacet,
	type ClientFacet,
	type EmployeeFacet,
	type FinanceFacet,
	type PartyFacets,
	type PatientFacet,
	type ReferrerFacet,
} from '@clinks/domain/party-facets';
import type { PartyRoleEntry, RoleCheck } from '@clinks/domain/party-roles';
import type { Session } from '../session/session.svelte.ts';
import type { ApiClient } from './api-client.ts';
import type { TableName, WorkspaceCache } from './database.ts';
import type { WorkspaceApi } from './workspace-api.ts';

/** Reactive tables watched by party list and detail resources. */
export const partyTableNames: readonly TableName[] = [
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
];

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

function fallbackIdentity(party: Party): PartyIdentity {
	const meta = {
		id: party.id,
		tenantId: party.tenantId,
		revision: party.revision,
		createdAt: party.createdAt,
		updatedAt: party.updatedAt,
		partyId: party.id,
	};
	if (party.kind === 'organization') {
		return {
			kind: 'organization',
			organization: {
				...meta,
				name: party.displayName,
				legalForm: '',
				uidNumber: '',
				vatNumber: '',
				industry: '',
			},
		};
	}
	const [firstName = '', ...rest] = party.displayName.trim().split(/\s+/);
	return {
		kind: 'person',
		person: {
			...meta,
			firstName: rest.length ? firstName : '',
			lastName: rest.length ? rest.join(' ') : firstName,
			salutation: '',
			title: '',
			birthday: null,
			gender: '',
		},
	};
}

export type PartyCollectionParts = {
	people: readonly PersonProfile[];
	organizations: readonly OrganizationProfile[];
	employments: readonly PartyEmployment[];
	contactPoints: readonly PartyContactPoint[];
	addresses: readonly PartyAddress[];
	roles: readonly PartyRoleEntry[];
	clientFacets: readonly ClientFacet[];
	patientFacets: readonly PatientFacet[];
	employeeFacets: readonly EmployeeFacet[];
	financeFacets: readonly FinanceFacet[];
	referrerFacets: readonly ReferrerFacet[];
};

function groupByParty<T extends { partyId: PartyId }>(rows: readonly T[]): Map<PartyId, T[]> {
	const map = new Map<PartyId, T[]>();
	for (const row of rows) {
		const list = map.get(row.partyId);
		if (list) list.push(row);
		else map.set(row.partyId, [row]);
	}
	return map;
}

function indexByParty<T extends { partyId: PartyId }>(rows: readonly T[]): Map<PartyId, T> {
	return new Map(rows.map((row) => [row.partyId, row]));
}

/** Assembles `PartyAggregate` instances for a list of parties from preloaded part collections. */
export function assemblePartyAggregates(parties: readonly Party[], parts: PartyCollectionParts): PartyAggregate[] {
	const people = indexByParty(parts.people);
	const organizations = indexByParty(parts.organizations);
	const contactPoints = groupByParty(parts.contactPoints);
	const addresses = groupByParty(parts.addresses);
	const roles = groupByParty(parts.roles);
	const employments = new Map<PartyId, PartyEmployment[]>();
	for (const emp of parts.employments) {
		for (const pid of new Set([emp.personPartyId, emp.organizationPartyId])) {
			const list = employments.get(pid);
			if (list) list.push(emp);
			else employments.set(pid, [emp]);
		}
	}
	const clients = indexByParty(parts.clientFacets);
	const patients = indexByParty(parts.patientFacets);
	const employees = indexByParty(parts.employeeFacets);
	const finance = indexByParty(parts.financeFacets);
	const referrers = indexByParty(parts.referrerFacets);

	return parties.map((party) => {
		const person = party.kind === 'person' ? people.get(party.id) : undefined;
		const org = party.kind === 'organization' ? organizations.get(party.id) : undefined;
		const identity: PartyIdentity = person
			? { kind: 'person', person }
			: org
				? { kind: 'organization', organization: org }
				: fallbackIdentity(party);
		const facets: PartyFacets = {};
		const client = clients.get(party.id);
		if (client) facets.client = client;
		const patient = patients.get(party.id);
		if (patient) facets.patient = patient;
		const employee = employees.get(party.id);
		if (employee) facets.employee = employee;
		const fin = finance.get(party.id);
		if (fin) facets.finance = fin;
		const referrer = referrers.get(party.id);
		if (referrer) facets.referrer = referrer;

		return {
			party,
			identity,
			roles: roles.get(party.id) ?? [],
			contactPoints: contactPoints.get(party.id) ?? [],
			addresses: addresses.get(party.id) ?? [],
			employments: employments.get(party.id) ?? [],
			facets,
		};
	});
}

/** Builds one `PartyAggregate` synchronously from the in-memory `WorkspaceCache` (for mock backend services). */
export function buildPartyAggregateFromCache(
	db: WorkspaceCache,
	tenantId: TenantId,
	partyId: PartyId,
): PartyAggregate | null {
	const party = db.table('parties').find((row) => row.tenantId === tenantId && row.id === partyId);
	if (!party) return null;
	const byParty = <T extends { tenantId: TenantId; partyId: PartyId }>(rows: readonly T[]) =>
		rows.filter((row) => row.tenantId === tenantId && row.partyId === partyId);
	const [aggregate] = assemblePartyAggregates([party], {
		people: byParty(db.table('partyPeople')),
		organizations: byParty(db.table('partyOrganizations')),
		employments: db
			.table('partyEmployments')
			.filter(
				(row) => row.tenantId === tenantId && (row.personPartyId === partyId || row.organizationPartyId === partyId),
			),
		contactPoints: byParty(db.table('partyContactPoints')),
		addresses: byParty(db.table('partyAddresses')),
		roles: byParty(db.table('partyRoles')),
		clientFacets: byParty(db.table('clientFacets')),
		patientFacets: byParty(db.table('patientFacets')),
		employeeFacets: byParty(db.table('employeeFacets')),
		financeFacets: byParty(db.table('financeFacets')),
		referrerFacets: byParty(db.table('referrerFacets')),
	});
	return aggregate ?? null;
}

async function emptyList<T>(): Promise<T[]> {
	return [];
}

/** Who is signed in, as the loaders and role checks need it: a workspace passes itself. */
export interface PartyReader {
	api: WorkspaceApi;
	session: Pick<Session, 'can' | 'hasModule'>;
}

/** What the signed-in person may do with roles and facets: their rights and the booked modules. */
export function sessionRoleCheck({ session }: Pick<PartyReader, 'session'>): RoleCheck {
	return {
		grants: (permission) => session.can(permission),
		booked: (module) => session.hasModule(module),
	};
}

/** Loads all visible parties with their roles, endpoints, addresses, employments and permitted facets. */
export async function loadPartyViews(workspace: PartyReader, where?: (party: Party) => boolean): Promise<PartyView[]> {
	const { api } = workspace;
	const check = sessionRoleCheck(workspace);
	const [
		parties,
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
		api.parties.list(where),
		api.partyPeople.list(),
		api.partyOrganizations.list(),
		api.partyEmployments.list(),
		api.partyContactPoints.list(),
		api.partyAddresses.list(),
		api.partyRoles.list(),
		canSeeFacet('client', check) ? api.clientFacets.list() : emptyList<ClientFacet>(),
		canSeeFacet('patient', check) ? api.patientFacets.list() : emptyList<PatientFacet>(),
		canSeeFacet('employee', check) ? api.employeeFacets.list() : emptyList<EmployeeFacet>(),
		canSeeFacet('finance', check) ? api.financeFacets.list() : emptyList<FinanceFacet>(),
		canSeeFacet('referrer', check) ? api.referrerFacets.list() : emptyList<ReferrerFacet>(),
	]);
	return assemblePartyAggregates(parties, {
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
	}).map(toPartyView);
}

/** Loads one party and its composed aggregate parts, skipping facets the caller may not see. */
export async function loadPartyView(workspace: PartyReader, partyId: PartyId): Promise<PartyView> {
	const { api } = workspace;
	const check = sessionRoleCheck(workspace);
	const forParty = <T extends { partyId: PartyId }>(row: T) => row.partyId === partyId;
	const [
		party,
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
		api.parties.get(partyId),
		api.partyPeople.list(forParty),
		api.partyOrganizations.list(forParty),
		api.partyEmployments.list((row) => row.personPartyId === partyId || row.organizationPartyId === partyId),
		api.partyContactPoints.list(forParty),
		api.partyAddresses.list(forParty),
		api.partyRoles.list(forParty),
		canSeeFacet('client', check) ? api.clientFacets.list(forParty) : emptyList<ClientFacet>(),
		canSeeFacet('patient', check) ? api.patientFacets.list(forParty) : emptyList<PatientFacet>(),
		canSeeFacet('employee', check) ? api.employeeFacets.list(forParty) : emptyList<EmployeeFacet>(),
		canSeeFacet('finance', check) ? api.financeFacets.list(forParty) : emptyList<FinanceFacet>(),
		canSeeFacet('referrer', check) ? api.referrerFacets.list(forParty) : emptyList<ReferrerFacet>(),
	]);
	const [aggregate] = assemblePartyAggregates([party], {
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
	});
	return toPartyView(aggregate);
}

/** Merges `mergeId` into `keepId`: `remotePartyMerge` on the API, the demo's own in the browser. */
export type PartyMerge = (keepId: PartyId, mergeId: PartyId) => Promise<MergePartiesResponse>;

/** The server merges atomically; the edits saved on this device are uploaded first. */
export function remotePartyMerge(client: ApiClient, sync: () => { uploaded(): Promise<void> } | null): PartyMerge {
	return async (keepId, mergeId) => {
		await sync()?.uploaded();
		return client.request<MergePartiesResponse>('POST', '/parties/merge', { keepId, mergeId });
	};
}
