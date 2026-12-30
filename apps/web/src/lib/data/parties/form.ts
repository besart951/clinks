import {
	organizationProfileSchema,
	partyAddressSchema,
	partyContactPointSchema,
	personProfileSchema,
} from '@clinks/contracts/forms/parties';
import type { Draft } from '@clinks/contracts/repository';
import type { Address } from '@clinks/domain/address';
import { emptyAddress, splitStreet } from '@clinks/domain/address';
import type { ContactLanguage } from '@clinks/domain/contacts';
import type { LabelId, PartyId } from '@clinks/domain/ids';
import { computePartyDisplayName, type Party, type PartyKind } from '@clinks/domain/party';
import type { PartyAddress } from '@clinks/domain/party-addresses';
import type { PartyContactPoint } from '@clinks/domain/party-contact-points';
import type { CalendarDate } from '@clinks/domain/records';
import type { ZodType } from 'zod';
import { ApiError } from '../api-error.ts';
import { validationError } from '../repository.ts';
import type { PartyView } from './directory.ts';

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
export function personFields(value: PartyFormValue) {
	return { firstName: value.firstName.trim(), lastName: value.lastName.trim(), birthday: value.birthday };
}

export function personDraft(partyId: PartyId, value: PartyFormValue) {
	return { partyId, ...personFields(value), salutation: '', title: '', gender: '' };
}

export function organizationDraft(partyId: PartyId, value: PartyFormValue) {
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
	// The draft schema expects a UUID before a new record has been allocated. This id is never written.
	const party = { id: '00000000-0000-0000-0000-000000000000' as PartyId, kind: value.kind };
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
