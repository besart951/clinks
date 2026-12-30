import type { PartyId, TenantId } from '@clinks/domain/ids';
import type { OrganizationProfile, Party, PartyIdentity, PersonProfile } from '@clinks/domain/party';
import type { PartyAddress } from '@clinks/domain/party-addresses';
import type { PartyAggregate } from '@clinks/domain/party-contactable';
import { type PartyContactPoint } from '@clinks/domain/party-contact-points';
import type { PartyEmployment } from '@clinks/domain/party-employments';
import {
	type ClientFacet,
	type EmployeeFacet,
	type FinanceFacet,
	type PartyFacets,
	type PatientFacet,
	type ReferrerFacet,
} from '@clinks/domain/party-facets';
import type { PartyRoleEntry } from '@clinks/domain/party-roles';
import type { WorkspaceCache } from '../database.ts';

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
	return Map.groupBy(rows, (row) => row.partyId);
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
	db: Pick<WorkspaceCache, 'table'>,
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
