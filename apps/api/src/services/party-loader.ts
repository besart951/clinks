import type { Tx } from '@clinks/db/scope';
import type {
	ContactPointId,
	EmploymentId,
	FacetId,
	LabelId,
	PartyAddressId,
	PartyId,
	PartyRoleId,
	TenantId,
	UserId,
} from '@clinks/domain/ids';
import type { Party, PartyIdentity } from '@clinks/domain/party';
import type { PartyAddress } from '@clinks/domain/party-addresses';
import type { PartyContactPoint } from '@clinks/domain/party-contact-points';
import type { PartyAggregate } from '@clinks/domain/party-contactable';
import type { PartyEmployment } from '@clinks/domain/party-employments';
import type {
	ClientFacet,
	EmployeeFacet,
	FinanceFacet,
	PartyFacets,
	PatientFacet,
	ReferrerFacet,
} from '@clinks/domain/party-facets';
import type { PartyRoleEntry } from '@clinks/domain/party-roles';
import { sql } from 'kysely';
import { uuid } from '../crypto.ts';

function iso(value: Date | string): string {
	return value instanceof Date ? value.toISOString() : String(value);
}

function isoOrNull(value: Date | string | null | undefined): string | null {
	return value ? iso(value) : null;
}

function tenantMeta<Key extends string>(row: {
	id: string;
	tenantId: string;
	revision: number;
	createdAt: Date | string;
	updatedAt: Date | string;
}) {
	return {
		id: row.id as Key,
		tenantId: row.tenantId as TenantId,
		revision: row.revision,
		createdAt: iso(row.createdAt),
		updatedAt: iso(row.updatedAt),
	};
}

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
	const [
		people,
		organizations,
		roles,
		contactPoints,
		addresses,
		employments,
		clientFacets,
		patientFacets,
		employeeFacets,
		financeFacets,
		referrerFacets,
	] = await Promise.all([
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
		tx.selectFrom('client_facets').selectAll().where('partyId', 'in', visibleIds).execute(),
		tx.selectFrom('patient_facets').selectAll().where('partyId', 'in', visibleIds).execute(),
		tx.selectFrom('employee_facets').selectAll().where('partyId', 'in', visibleIds).execute(),
		tx.selectFrom('finance_facets').selectAll().where('partyId', 'in', visibleIds).execute(),
		tx.selectFrom('referrer_facets').selectAll().where('partyId', 'in', visibleIds).execute(),
	]);

	const personByParty = new Map(people.map((row) => [row.partyId, row]));
	const orgByParty = new Map(organizations.map((row) => [row.partyId, row]));
	const clientByParty = new Map(clientFacets.map((row) => [row.partyId, row]));
	const patientByParty = new Map(patientFacets.map((row) => [row.partyId, row]));
	const employeeByParty = new Map(employeeFacets.map((row) => [row.partyId, row]));
	const financeByParty = new Map(financeFacets.map((row) => [row.partyId, row]));
	const referrerByParty = new Map(referrerFacets.map((row) => [row.partyId, row]));

	const rolesByParty = groupBy(roles, (row) => row.partyId);
	const pointsByParty = groupBy(contactPoints, (row) => row.partyId);
	const addressesByParty = groupBy(addresses, (row) => row.partyId);

	const result = new Map<PartyId, PartyAggregate>();
	for (const row of partyRows) {
		const id = row.id as PartyId;
		const party: Party = {
			...tenantMeta<PartyId>(row),
			kind: row.kind,
			displayName: row.displayName,
			language: row.language,
			notes: row.notes,
			labels: (row.labels ?? []) as LabelId[],
			newsletter: row.newsletter,
			newsletterEmail: row.newsletterEmail,
			newsletterConsentAt: isoOrNull(row.newsletterConsentAt),
			reminders: row.reminders,
			archived: row.archived,
		};

		const identity: PartyIdentity =
			row.kind === 'organization'
				? {
						kind: 'organization',
						organization: (() => {
							const org = orgByParty.get(row.id);
							return {
								...(org ? tenantMeta<PartyId>(org) : tenantMeta<PartyId>(row)),
								partyId: id,
								name: org?.name ?? row.displayName,
								legalForm: org?.legalForm ?? '',
								uidNumber: org?.uidNumber ?? '',
								vatNumber: org?.vatNumber ?? '',
								industry: org?.industry ?? '',
							};
						})(),
					}
				: {
						kind: 'person',
						person: (() => {
							const person = personByParty.get(row.id);
							return {
								...(person ? tenantMeta<PartyId>(person) : tenantMeta<PartyId>(row)),
								partyId: id,
								firstName: person?.firstName ?? '',
								lastName: person?.lastName ?? '',
								salutation: person?.salutation ?? '',
								title: person?.title ?? '',
								birthday: person?.birthday ?? null,
								gender: person?.gender ?? '',
							};
						})(),
					};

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

		const partyEmployments: PartyEmployment[] = employments
			.filter((emp) => emp.personPartyId === row.id || emp.organizationPartyId === row.id)
			.map((emp) => ({
				...tenantMeta<EmploymentId>(emp),
				personPartyId: emp.personPartyId as PartyId,
				organizationPartyId: emp.organizationPartyId as PartyId,
				roleTitle: emp.roleTitle,
				department: emp.department,
				startDate: emp.startDate,
				endDate: emp.endDate,
				isPrimary: emp.isPrimary,
			}));

		const facets: PartyFacets = {};
		const client = clientByParty.get(row.id);
		if (client) {
			facets.client = {
				...tenantMeta<FacetId>(client),
				partyId: id,
				status: client.status,
				ahvNumber: client.ahvNumber,
				insuranceNumber: client.insuranceNumber,
				billingMode: client.billingMode,
				careLevel: client.careLevel,
				klvNote: client.klvNote,
				region: client.region,
			} satisfies ClientFacet;
		}
		const patient = patientByParty.get(row.id);
		if (patient) {
			facets.patient = {
				...tenantMeta<FacetId>(patient),
				partyId: id,
				ahvNumber: patient.ahvNumber,
				insuranceNumber: patient.insuranceNumber,
				billingMode: patient.billingMode,
				referralNote: patient.referralNote,
			} satisfies PatientFacet;
		}
		const employee = employeeByParty.get(row.id);
		if (employee) {
			facets.employee = {
				...tenantMeta<FacetId>(employee),
				partyId: id,
				userId: employee.userId as UserId | null,
				employeeNumber: employee.employeeNumber,
				jobTitle: employee.jobTitle,
				department: employee.department,
				weeklyTargetMinutes: employee.weeklyTargetMinutes,
				active: employee.active,
			} satisfies EmployeeFacet;
		}
		const finance = financeByParty.get(row.id);
		if (finance) {
			facets.finance = {
				...tenantMeta<FacetId>(finance),
				partyId: id,
				debtorNumber: finance.debtorNumber,
				creditorNumber: finance.creditorNumber,
				iban: finance.iban,
				paymentTermDays: finance.paymentTermDays,
				vatNumber: finance.vatNumber,
				billingMode: finance.billingMode,
			} satisfies FinanceFacet;
		}
		const referrer = referrerByParty.get(row.id);
		if (referrer) {
			facets.referrer = {
				...tenantMeta<FacetId>(referrer),
				partyId: id,
				glnNumber: referrer.glnNumber,
				zsrNumber: referrer.zsrNumber,
				specialty: referrer.specialty,
				institution: referrer.institution,
			} satisfies ReferrerFacet;
		}

		result.set(id, {
			party,
			identity,
			roles: partyRolesList,
			contactPoints: partyPoints,
			addresses: partyAddresses,
			employments: partyEmployments,
			facets,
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

/** Ensures a workspace member has a corresponding person `party`, `'employee'` role and `employee_facets` row. */
export async function bootstrapEmployeeParty(
	tx: Tx,
	tenantId: string,
	user: { id: string; email: string; firstName: string; lastName: string; jobTitle?: string },
): Promise<PartyId> {
	const existing = await tx
		.selectFrom('employee_facets')
		.select('partyId')
		.where('userId', '=', user.id)
		.executeTakeFirst();
	if (existing) return existing.partyId as PartyId;

	const partyId = uuid() as PartyId;
	const displayName = `${user.firstName} ${user.lastName}`.trim() || user.email;
	await tx.insertInto('parties').values({ id: partyId, tenantId, kind: 'person', displayName }).execute();
	await tx
		.insertInto('party_people')
		.values({
			id: partyId,
			tenantId,
			partyId,
			kind: 'person',
			firstName: user.firstName,
			lastName: user.lastName,
		})
		.execute();
	const email = user.email.trim().toLowerCase();
	if (email) {
		await tx
			.insertInto('party_contact_points')
			.values({
				id: uuid(),
				tenantId,
				partyId,
				channel: 'email',
				context: 'business',
				employmentId: null,
				value: email,
				isPrimary: true,
			})
			.execute();
	}
	await tx.insertInto('party_roles').values({ id: uuid(), tenantId, partyId, role: 'employee' }).execute();
	await tx
		.insertInto('employee_facets')
		.values({
			id: uuid(),
			tenantId,
			partyId,
			userId: user.id,
			jobTitle: user.jobTitle ?? '',
			active: true,
		})
		.execute();
	return partyId;
}

function groupBy<T, K extends string>(items: readonly T[], keyOf: (item: T) => K): Map<K, T[]> {
	const map = new Map<K, T[]>();
	for (const item of items) {
		const key = keyOf(item);
		const list = map.get(key) ?? [];
		list.push(item);
		map.set(key, list);
	}
	return map;
}
