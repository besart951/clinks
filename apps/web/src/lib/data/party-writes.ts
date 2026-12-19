import type { Draft, Repository, VersionedRecord } from '@clinks/contracts/repository';
import {
	organizationProfileSchema,
	partyAddressSchema,
	partyContactPointSchema,
	personProfileSchema,
} from '@clinks/contracts/schemas';
import { emptyAddress, splitStreet } from '@clinks/domain/address';
import { defaultClientStatus } from '@clinks/domain/client-status';
import type { LabelId, PartyId } from '@clinks/domain/ids';
import { computePartyDisplayName, type Party, type PartyKind } from '@clinks/domain/party';
import type { PartyAddress } from '@clinks/domain/party-addresses';
import { contactableSources } from '@clinks/domain/party-contactable';
import type { PartyContactPoint } from '@clinks/domain/party-contact-points';
import {
	canSetFacet,
	type ClientFacet,
	type EmployeeFacet,
	type FinanceFacet,
	type PatientFacet,
	type ReferrerFacet,
} from '@clinks/domain/party-facets';
import { canSetPartyRole, type RoleCheck } from '@clinks/domain/party-roles';
import type { ContactLanguage } from '@clinks/domain/contacts';
import type { CalendarDate } from '@clinks/domain/records';
import type { Address } from '@clinks/domain/address';
import type { ZodType } from 'zod';
import { ApiError } from './api-error.ts';
import type { PartyView } from './parties.ts';
import { validationError } from './repository.ts';
import type { WorkspaceApi } from './workspace-api.ts';

/** The ways to reach a party that the contact form and the master data show as one field each. */
export const formChannels = ['email', 'phone', 'mobile'] as const;
export type FormChannel = (typeof formChannels)[number];

/** What the contact form edits: who the party is and the main ways to reach it. */
export type PartyFormValue = {
	kind: PartyKind;
	firstName: string;
	lastName: string;
	birthday: CalendarDate | null;
	organizationName: string;
	email: string;
	phone: string;
	mobile: string;
	address: Address;
	language: ContactLanguage | null;
	notes: string;
	labels: LabelId[];
};

export function emptyPartyForm(kind: PartyKind = 'person'): PartyFormValue {
	return {
		kind,
		firstName: '',
		lastName: '',
		birthday: null,
		organizationName: '',
		email: '',
		phone: '',
		mobile: '',
		address: emptyAddress(),
		language: null,
		notes: '',
		labels: [],
	};
}

export function partyFormOf(view: PartyView): PartyFormValue {
	const { identity } = view.aggregate;
	const { contactable, party } = view;
	return {
		...emptyPartyForm(party.kind),
		...(identity.kind === 'person'
			? { firstName: identity.person.firstName, lastName: identity.person.lastName, birthday: identity.person.birthday }
			: { organizationName: identity.organization.name }),
		email: contactable.email ?? '',
		phone: contactable.phone ?? '',
		mobile: contactable.mobile ?? '',
		address: { ...(contactable.address ?? emptyAddress()) },
		language: party.language,
		notes: party.notes,
		labels: [...party.labels],
	};
}

/** The name the party gets from the form, as the server derives it from the profile. */
export function partyFormName(value: PartyFormValue): string {
	return value.kind === 'organization'
		? computePartyDisplayName({ kind: 'organization', organization: { name: value.organizationName } })
		: computePartyDisplayName({ kind: 'person', person: value });
}

/** A new entry of a person is private, one of an organisation is its business one. */
export function defaultContext(kind: PartyKind): 'private' | 'business' {
	return kind === 'organization' ? 'business' : 'private';
}

/** What the form knows of a person; the rest of the profile is not the form's to change. */
function personFields(value: PartyFormValue) {
	return { firstName: value.firstName.trim(), lastName: value.lastName.trim(), birthday: value.birthday };
}

function personDraft(partyId: PartyId, value: PartyFormValue) {
	return { partyId, ...personFields(value), salutation: '', title: '', gender: '' };
}

function organizationDraft(partyId: PartyId, value: PartyFormValue) {
	return { partyId, name: value.organizationName.trim(), legalForm: '', uidNumber: '', vatNumber: '', industry: '' };
}

export function contactPointDraft(
	party: Pick<Party, 'id' | 'kind'>,
	channel: PartyContactPoint['channel'],
	value: string,
): Draft<PartyContactPoint> {
	return {
		partyId: party.id,
		channel,
		context: defaultContext(party.kind),
		employmentId: null,
		value: value.trim(),
		label: '',
		isPrimary: true,
	};
}

/** «Bahnhofstrasse 57» typed or autofilled into the street gets its number moved over. */
export function cleanAddress(address: Address): Required<Address> {
	const street = address.houseNumber.trim()
		? { street: address.street.trim(), houseNumber: address.houseNumber.trim() }
		: splitStreet(address.street.trim());
	return {
		...street,
		zip: address.zip.trim(),
		city: address.city.trim(),
		country: address.country?.trim().toUpperCase() || 'CH',
		extra: address.extra?.trim() ?? '',
	};
}

export function hasAddress(address: Address): boolean {
	return Boolean(address.street || address.zip || address.city);
}

export function addressDraft(party: Pick<Party, 'id' | 'kind'>, address: Address): Draft<PartyAddress> {
	return {
		partyId: party.id,
		context: defaultContext(party.kind),
		employmentId: null,
		...cleanAddress(address),
		isPrimary: true,
	};
}

/**
 * Checks the whole form before the first write, so a party is never left without its profile. The errors carry
 * the form's field names.
 */
export function partyFormErrors(value: PartyFormValue, localize: (key: string) => string) {
	const fields: { [field: string]: string } = {};
	const check = (schema: ZodType, draft: unknown, rename: { [field: string]: string }) => {
		const error = validationError(schema, draft, localize);
		for (const [field, message] of Object.entries(error?.fields ?? {})) fields[rename[field] ?? field] ??= message;
	};
	const party = { id: crypto.randomUUID() as PartyId, kind: value.kind };
	if (value.kind === 'person') check(personProfileSchema, personDraft(party.id, value), {});
	else check(organizationProfileSchema, organizationDraft(party.id, value), { name: 'organizationName' });
	for (const channel of formChannels)
		check(partyContactPointSchema, contactPointDraft(party, channel, value[channel]), { value: channel });
	check(partyAddressSchema, addressDraft(party, value.address), { zip: 'address.zip' });
	return fields;
}
export function checkPartyForm(value: PartyFormValue, localize: (key: string) => string) {
	const fields = partyFormErrors(value, localize);
	if (Object.keys(fields).length) throw new ApiError('validation', localize('error.validation'), fields);
}

/** Creates the party with its profile, contact points and address. */
export async function createParty(
	api: WorkspaceApi,
	value: PartyFormValue,
	localize: (key: string) => string,
): Promise<Party> {
	checkPartyForm(value, localize);
	const party = await api.parties.create({
		kind: value.kind,
		displayName: partyFormName(value),
		language: value.language,
		notes: value.notes,
		labels: value.labels,
		newsletterConsentAt: null,
		reminders: true,
		archived: false,
	});
	// The profile shares the party's id.
	if (party.kind === 'person') await api.partyPeople.create(personDraft(party.id, value), party.id);
	else await api.partyOrganizations.create(organizationDraft(party.id, value), party.id);
	const address = addressDraft(party, value.address);
	await Promise.all([
		...formChannels
			.filter((channel) => value[channel].trim())
			.map((channel) => api.partyContactPoints.create(contactPointDraft(party, channel, value[channel]))),
		...(hasAddress(address) ? [api.partyAddresses.create(address)] : []),
	]);
	return party;
}

/** Saves a contact point shown as one field: changes the entry it was read from, adds one or removes it. */
export async function writeContactPoint(
	api: WorkspaceApi,
	party: Pick<Party, 'id' | 'kind'>,
	channel: FormChannel,
	value: string,
	current: PartyContactPoint | null,
): Promise<void> {
	const next = value.trim();
	if (current) {
		if (!next) await api.partyContactPoints.remove(current.id);
		else if (next !== current.value) await api.partyContactPoints.update(current.id, current.revision, { value: next });
	} else if (next) await api.partyContactPoints.create(contactPointDraft(party, channel, next));
}

/** Saves the address shown as one field, like `writeContactPoint`. */
export async function writeAddress(
	api: WorkspaceApi,
	party: Pick<Party, 'id' | 'kind'>,
	address: Address,
	current: PartyAddress | null,
): Promise<void> {
	const next = cleanAddress({
		...address,
		country: address.country ?? current?.country,
		extra: address.extra ?? current?.extra,
	});
	if (current) {
		const patch = changes(current, next);
		if (!hasAddress(next)) await api.partyAddresses.remove(current.id);
		else if (patch) await api.partyAddresses.update(current.id, current.revision, patch);
	} else if (hasAddress(next)) await api.partyAddresses.create(addressDraft(party, next));
}

/** The fields of `next` that differ from `current`, so an unchanged record is not written; `null` when none does. */
function changes<Row extends object>(current: Row, next: Partial<Row>): Partial<Row> | null {
	const changed = Object.entries(next).filter(
		([field, value]) => JSON.stringify(value) !== JSON.stringify(current[field as keyof Row]),
	);
	return changed.length > 0 ? (Object.fromEntries(changed) as Partial<Row>) : null;
}

/** Saves what the form changed on an existing party; a party keeps its kind. */
export async function updateParty(
	api: WorkspaceApi,
	view: PartyView,
	value: PartyFormValue,
	localize: (key: string) => string,
): Promise<Party> {
	const { party, aggregate } = view;
	checkPartyForm({ ...value, kind: party.kind }, localize);
	const { identity } = aggregate;
	if (identity.kind === 'person') {
		const patch = changes(identity.person, personFields(value));
		if (patch) await api.partyPeople.update(identity.person.id, identity.person.revision, patch);
	} else {
		const patch = changes(identity.organization, { name: value.organizationName.trim() });
		if (patch) await api.partyOrganizations.update(identity.organization.id, identity.organization.revision, patch);
	}
	const sources = contactableSources(aggregate);
	await Promise.all([
		...formChannels.map((channel) => writeContactPoint(api, party, channel, value[channel], sources[channel])),
		writeAddress(api, party, value.address, sources.address),
	]);
	const patch = changes(party, { language: value.language, notes: value.notes, labels: value.labels });
	return patch ? api.parties.update(party.id, party.revision, patch) : party;
}

/**
 * Saves the name, birthday and language decided for a party, whatever is there: after a merge filled the kept
 * party's blanks from the other one, the decision still holds. The records are read now, not taken from a view.
 */
export async function writeDecidedIdentity(
	api: WorkspaceApi,
	party: Pick<Party, 'id' | 'kind'>,
	value: PartyFormValue,
): Promise<void> {
	if (party.kind === 'person') {
		const person = await api.partyPeople.get(party.id);
		await api.partyPeople.update(person.id, person.revision, personFields(value));
	} else {
		const organization = await api.partyOrganizations.get(party.id);
		await api.partyOrganizations.update(organization.id, organization.revision, {
			name: value.organizationName.trim(),
		});
	}
	const current = await api.parties.get(party.id);
	await api.parties.update(current.id, current.revision, { language: value.language });
}

/**
 * Makes sure a client has the record for the client's own fields, and saves `patch` on it. The record and the
 * client's status are read here, so two quick edits do not create it twice or bring an old status back.
 */
export function writeClientFacet(
	api: WorkspaceApi,
	partyId: PartyId,
	patch: Partial<Draft<ClientFacet>>,
): Promise<ClientFacet> {
	return writeRoleFacet(
		api.clientFacets,
		partyId,
		async () => {
			const [role] = await api.partyRoles.list((entry) => entry.partyId === partyId && entry.role === 'client');
			return {
				partyId,
				status: role?.status ?? defaultClientStatus,
				ahvNumber: '',
				insuranceNumber: '',
				billingMode: null,
				careLevel: '',
				klvNote: '',
				region: '',
			};
		},
		patch,
	);
}

/** Makes sure a patient has the record for the patient's own fields, and saves `patch` on it. */
export function writePatientFacet(
	api: WorkspaceApi,
	partyId: PartyId,
	patch: Partial<Draft<PatientFacet>>,
): Promise<PatientFacet> {
	return writeRoleFacet(
		api.patientFacets,
		partyId,
		{
			partyId,
			ahvNumber: '',
			insuranceNumber: '',
			billingMode: null,
			referralNote: '',
		},
		patch,
	);
}

// The first two edits can overlap before either has created the facet. Serialize per repository and party.
const facetWrites = new WeakMap<object, Map<PartyId, Promise<unknown>>>();

function writeRoleFacet<Row extends VersionedRecord & { partyId: PartyId }>(
	repo: Repository<Row>,
	partyId: PartyId,
	defaults: Draft<Row> | (() => Promise<Draft<Row>>),
	patch: Partial<Draft<Row>>,
): Promise<Row> {
	const writes = facetWrites.get(repo) ?? new Map<PartyId, Promise<unknown>>();
	facetWrites.set(repo, writes);
	async function save() {
		const [current] = await repo.list((row) => row.partyId === partyId);
		if (current) return repo.update(current.id, current.revision, patch);
		const initial = typeof defaults === 'function' ? await defaults() : defaults;
		return repo.create({ ...initial, ...patch, partyId });
	}
	const pending = (writes.get(partyId) ?? Promise.resolve()).then(save, save);
	writes.set(partyId, pending);
	return pending.finally(() => {
		if (writes.get(partyId) === pending) writes.delete(partyId);
	});
}

export function writeEmployeeFacet(
	api: WorkspaceApi,
	partyId: PartyId,
	patch: Partial<Omit<Draft<EmployeeFacet>, 'partyId'>>,
) {
	return writeRoleFacet(
		api.employeeFacets,
		partyId,
		{
			partyId,
			employeeNumber: '',
			jobTitle: '',
			department: '',
			weeklyTargetMinutes: null,
			active: true,
			userId: null,
			gln: '',
			zsr: '',
		},
		patch,
	);
}
export function writeFinanceFacet(
	api: WorkspaceApi,
	partyId: PartyId,
	patch: Partial<Omit<Draft<FinanceFacet>, 'partyId'>>,
) {
	return writeRoleFacet(
		api.financeFacets,
		partyId,
		{
			partyId,
			debtorNumber: '',
			creditorNumber: '',
			iban: '',
			paymentTermDays: null,
			vatNumber: '',
			billingMode: null,
		},
		patch,
	);
}
export function writeReferrerFacet(
	api: WorkspaceApi,
	partyId: PartyId,
	patch: Partial<Omit<Draft<ReferrerFacet>, 'partyId'>>,
) {
	return writeRoleFacet(
		api.referrerFacets,
		partyId,
		{ partyId, glnNumber: '', zsrNumber: '', specialty: '', institution: '' },
		patch,
	);
}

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

/**
 * Removes a party; the server removes what belongs to it in the same step, or refuses when invoices or a clinical
 * record still name it. Returns how to put the party back with the parts the caller may write.
 */
export async function removeParty(api: WorkspaceApi, view: PartyView, check: RoleCheck): Promise<() => Promise<void>> {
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
