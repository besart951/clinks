import type { MergePartiesResponse } from '@clinks/contracts/parties';
import type { Draft } from '@clinks/contracts/repository';
import { defaultClientStatus } from '@clinks/domain/client-status';
import type { PartyId, TenantId } from '@clinks/domain/ids';
import type { OrganizationProfile, Party, PartyIdentity, PersonProfile } from '@clinks/domain/party';
import type { AddressContext, PartyAddress } from '@clinks/domain/party-addresses';
import type { Contactable, PartyAggregate } from '@clinks/domain/party-contactable';
import { toContactable } from '@clinks/domain/party-contactable';
import type { ContactPointChannel, ContactPointContext, PartyContactPoint } from '@clinks/domain/party-contact-points';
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
import type { Address } from '@clinks/domain/types';
import type { Workspace } from '../workspace.svelte.ts';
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

/** Composed read view unifying a party, its full aggregate, and purpose-specific communication projections. */
export type PartyView = {
	readonly party: Party;
	readonly aggregate: PartyAggregate;
	readonly contactable: Contactable;
	readonly billing: Contactable;
	readonly care: Contactable;
};

/** Adapts a `PartyAggregate` into a `PartyView` without subclassing or inheritance. */
export function toPartyView(aggregate: PartyAggregate): PartyView {
	return {
		party: aggregate.party,
		aggregate,
		contactable: toContactable(aggregate, 'general'),
		billing: toContactable(aggregate, 'billing'),
		care: toContactable(aggregate, 'care'),
	};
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
export function assemblePartyAggregates(
	parties: readonly Party[],
	parts: PartyCollectionParts,
): PartyAggregate[] {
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

function roleCheckOf(workspace: Workspace): RoleCheck {
	return {
		grants: (permission) => workspace.session.can(permission),
		booked: (module) => workspace.session.hasModule(module),
	};
}

/** Loads all visible parties with their roles, endpoints, addresses, employments and permitted facets. */
export async function loadPartyAggregates(
	workspace: Workspace,
	where?: (party: Party) => boolean,
): Promise<PartyView[]> {
	const { api } = workspace;
	const check = roleCheckOf(workspace);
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
export async function loadPartyAggregate(workspace: Workspace, partyId: PartyId): Promise<PartyView> {
	const { api } = workspace;
	const check = roleCheckOf(workspace);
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

/** Creates, updates, or removes the primary non-employment contact point for a `(channel, context)` slot. */
export async function upsertPrimaryContactPoint(
	api: WorkspaceApi,
	partyId: PartyId,
	channel: ContactPointChannel,
	context: ContactPointContext,
	rawValue: string,
	existing?: PartyContactPoint | null,
): Promise<PartyContactPoint | null> {
	const value = rawValue.trim();
	const current =
		existing ??
		(
			await api.partyContactPoints.list(
				(row) => row.partyId === partyId && row.channel === channel && row.context === context && row.employmentId === null,
			)
		).find((row) => row.isPrimary) ??
		null;
	if (!value) {
		if (current) await api.partyContactPoints.remove(current.id);
		return null;
	}
	if (current) {
		if (current.value === value && current.isPrimary) return current;
		return api.partyContactPoints.update(current.id, current.revision, { value, isPrimary: true });
	}
	const draft: Draft<PartyContactPoint> = {
		partyId,
		channel,
		context,
		employmentId: null,
		value,
		label: '',
		isPrimary: true,
	};
	return api.partyContactPoints.create(draft);
}

/** Creates, updates, or removes the primary non-employment postal address for `context`. */
export async function upsertPrimaryAddress(
	api: WorkspaceApi,
	partyId: PartyId,
	context: AddressContext,
	address: Address,
	existing?: PartyAddress | null,
): Promise<PartyAddress | null> {
	const clean: Address = {
		street: address.street.trim(),
		houseNumber: address.houseNumber.trim(),
		zip: address.zip.trim(),
		city: address.city.trim(),
	};
	const populated = Boolean(clean.street || clean.zip || clean.city);
	const current =
		existing ??
		(
			await api.partyAddresses.list(
				(row) => row.partyId === partyId && row.context === context && row.employmentId === null,
			)
		).find((row) => row.isPrimary) ??
		null;
	if (!populated) {
		if (current) await api.partyAddresses.remove(current.id);
		return null;
	}
	if (current) {
		return api.partyAddresses.update(current.id, current.revision, { ...clean, isPrimary: true });
	}
	const draft: Draft<PartyAddress> = {
		partyId,
		context,
		employmentId: null,
		...clean,
		country: 'CH',
		extra: '',
		isPrimary: true,
	};
	return api.partyAddresses.create(draft);
}

/** Ensures a party has a `client_facets` record and applies `patch`. */
export async function ensureClientFacet(
	api: WorkspaceApi,
	partyId: PartyId,
	patch: Partial<Draft<ClientFacet>>,
	existing?: ClientFacet,
): Promise<ClientFacet> {
	const current = existing ?? (await api.clientFacets.list((row) => row.partyId === partyId))[0];
	if (current) return api.clientFacets.update(current.id, current.revision, patch);
	return api.clientFacets.create({
		partyId,
		status: defaultClientStatus,
		ahvNumber: '',
		insuranceNumber: '',
		billingMode: null,
		careLevel: '',
		klvNote: '',
		region: '',
		...patch,
	});
}

/** Ensures a party has a `patient_facets` record and applies `patch`. */
export async function ensurePatientFacet(
	api: WorkspaceApi,
	partyId: PartyId,
	patch: Partial<Draft<PatientFacet>>,
	existing?: PatientFacet,
): Promise<PatientFacet> {
	const current = existing ?? (await api.patientFacets.list((row) => row.partyId === partyId))[0];
	if (current) return api.patientFacets.update(current.id, current.revision, patch);
	return api.patientFacets.create({
		partyId,
		ahvNumber: '',
		insuranceNumber: '',
		billingMode: null,
		referralNote: '',
		...patch,
	});
}

/** Atomically merges `mergeId` into `keepId` on the API (after syncing local writes) or the in-browser mock. */
export class PartyMerge {
	readonly #client: ApiClient | null;
	readonly #api: () => WorkspaceApi;
	readonly #sync: () => { uploaded(): Promise<void> } | null;

	constructor(client: ApiClient | null, api: () => WorkspaceApi, sync: () => { uploaded(): Promise<void> } | null) {
		this.#client = client;
		this.#api = api;
		this.#sync = sync;
	}

	async merge(keepId: PartyId, mergeId: PartyId): Promise<MergePartiesResponse> {
		if (!this.#client) return this.#api().mergeParties(keepId, mergeId);
		await this.#sync()?.uploaded();
		return this.#client.request<MergePartiesResponse>('POST', '/parties/merge', { keepId, mergeId });
	}
}
