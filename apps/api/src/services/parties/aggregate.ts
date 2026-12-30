import type { Tx } from '@clinks/db/scope';
import type { ContactPointId, EmploymentId, PartyAddressId, PartyId, PartyRoleId } from '@clinks/domain/ids';
import type { PartyAddress } from '@clinks/domain/party-addresses';
import type { PartyContactPoint } from '@clinks/domain/party-contact-points';
import type { PartyAggregate } from '@clinks/domain/party-contactable';
import type { PartyEmployment } from '@clinks/domain/party-employments';
import type { PartyRoleEntry } from '@clinks/domain/party-roles';
import { sql } from 'kysely';
import { tenantMeta } from '../row-meta.ts';
import { identityOf, partyOf } from './identity.ts';
import { loadFacets } from './read-facets.ts';

/** Loads a single composed `PartyAggregate` inside the active RLS transaction scope, or `null` if absent. */
export async function loadPartyAggregate(tx: Tx, partyId: string): Promise<PartyAggregate | null> {
	const loaded = await loadPartyAggregates(tx, [partyId]);
	return loaded.get(partyId as PartyId) ?? null;
}

/** Batch-loads composed `PartyAggregate` records (identity, roles, endpoints, addresses, employments, facets). */
export async function loadPartyAggregates(tx: Tx, partyIds: readonly string[]): Promise<Map<PartyId, PartyAggregate>> {
	const ids = [...new Set(partyIds)];
	if (ids.length === 0) return new Map();

	const partyRows = await tx.selectFrom('parties').selectAll().where('id', 'in', ids).execute();
	if (partyRows.length === 0) return new Map();

	const visibleIds = partyRows.map((row) => row.id);
	const [people, organizations, roles, contactPoints, addresses, employments, facetsFor] = await Promise.all([
		tx.selectFrom('party_people').selectAll().where('partyId', 'in', visibleIds).execute(),
		tx.selectFrom('party_organizations').selectAll().where('partyId', 'in', visibleIds).execute(),
		tx.selectFrom('party_roles').selectAll().where('partyId', 'in', visibleIds).execute(),
		tx.selectFrom('party_contact_points').selectAll().where('partyId', 'in', visibleIds).execute(),
		tx.selectFrom('party_addresses').selectAll().where('partyId', 'in', visibleIds).execute(),
		tx
			.selectFrom('party_employments')
			.selectAll()
			.where((eb) => eb.or([eb('personPartyId', 'in', visibleIds), eb('organizationPartyId', 'in', visibleIds)]))
			.execute(),
		loadFacets(tx, visibleIds),
	]);

	const personByParty = new Map(people.map((row) => [row.partyId, row]));
	const orgByParty = new Map(organizations.map((row) => [row.partyId, row]));

	const rolesByParty = Map.groupBy(roles, (row) => row.partyId);
	const pointsByParty = Map.groupBy(contactPoints, (row) => row.partyId);
	const addressesByParty = Map.groupBy(addresses, (row) => row.partyId);

	const jobsByParty = new Map<string, PartyEmployment[]>();
	for (const emp of employments) {
		const job: PartyEmployment = {
			...tenantMeta<EmploymentId>(emp),
			personPartyId: emp.personPartyId as PartyId,
			organizationPartyId: emp.organizationPartyId as PartyId,
			roleTitle: emp.roleTitle,
			department: emp.department,
			startDate: emp.startDate,
			endDate: emp.endDate,
			isPrimary: emp.isPrimary,
		};
		for (const owner of new Set([job.personPartyId, job.organizationPartyId])) {
			const jobs = jobsByParty.get(owner) ?? [];
			jobs.push(job);
			jobsByParty.set(owner, jobs);
		}
	}
	const result = new Map<PartyId, PartyAggregate>();
	for (const row of partyRows) {
		const id = row.id as PartyId;

		const party = partyOf(row);
		const identity = identityOf(row, personByParty.get(id), orgByParty.get(id));
		const partyRolesList: PartyRoleEntry[] = (rolesByParty.get(row.id) ?? []).map((entry) => ({
			...tenantMeta<PartyRoleId>(entry),
			partyId: id,
			role: entry.role,
			status: entry.status,
		}));

		const partyPoints: PartyContactPoint[] = (pointsByParty.get(row.id) ?? []).map((point) => ({
			...tenantMeta<ContactPointId>(point),
			partyId: id,
			channel: point.channel,
			context: point.context,
			employmentId: point.employmentId as EmploymentId | null,
			value: point.value,
			label: point.label,
			isPrimary: point.isPrimary,
		}));

		const partyAddresses: PartyAddress[] = (addressesByParty.get(row.id) ?? []).map((address) => ({
			...tenantMeta<PartyAddressId>(address),
			partyId: id,
			context: address.context,
			employmentId: address.employmentId as EmploymentId | null,
			street: address.street,
			houseNumber: address.houseNumber,
			zip: address.zip,
			city: address.city,
			country: address.country,
			extra: address.extra,
			isPrimary: address.isPrimary,
		}));

		result.set(id, {
			party,
			identity,
			roles: partyRolesList,
			contactPoints: partyPoints,
			addresses: partyAddresses,
			employments: jobsByParty.get(id) ?? [],
			facets: facetsFor(id),
		});
	}

	return result;
}

/** Finds the first party holding an email contact point matching `email` (case-insensitive, primary first). */
export async function findPartyByEmail(tx: Tx, email: string): Promise<PartyId | null> {
	const normalized = email.trim().toLowerCase();
	if (!normalized) return null;
	const row = await tx
		.selectFrom('party_contact_points')
		.select('partyId')
		.where('channel', '=', 'email')
		.where(sql<boolean>`lower(trim(value)) = ${normalized}`)
		.orderBy('isPrimary', 'desc')
		.orderBy('createdAt', 'asc')
		.orderBy('id', 'asc')
		.executeTakeFirst();
	return row ? (row.partyId as PartyId) : null;
}
