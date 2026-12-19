import { groupValue, readGroup, type InlineFieldSpec, type InlinePart } from '@clinks/ui/kit/inline-edit';
import { emptyAddress, formatAddress, isDomesticAddress, splitStreet, validPostcode } from '@clinks/domain/address';
import { swissPlaces } from '../address/places.svelte.ts';
import { ageOn, today } from '@clinks/domain/dates';
import { contactableSources, type Contactable, type ContactablePurpose } from '@clinks/domain/party-contactable';
import { contactLanguages, isContactLanguage } from '@clinks/domain/contacts';
import type { CalendarDate } from '@clinks/domain/records';
import type { Address } from '@clinks/domain/address';
import type { PartyView } from '../../data/parties.ts';
import { formChannels, writeAddress, writeContactPoint, type FormChannel } from '../../data/party-writes.ts';
import type { Workspace } from '../../workspace.svelte.ts';

export interface FieldText {
	t: (key: string, params?: { [name: string]: string | number }) => string;
	date: (value: CalendarDate) => string;
}

/** Street, house number, postal code and city as one row that edits in four inputs. */
export function addressField(address: Address, text: FieldText): InlineFieldSpec {
	const parts: InlinePart[] = [
		{ key: 'street', label: text.t('ui.ws.field.street'), value: address.street, autocomplete: 'off' },
		{ key: 'houseNumber', label: text.t('ui.ws.field.house_number'), value: address.houseNumber ?? '', narrow: true },
		{
			key: 'zip',
			label: text.t('ui.ws.field.zip'),
			value: address.zip,
			narrow: true,
			autocomplete: 'off',
			inputmode: isDomesticAddress(address.country) ? 'numeric' : 'text',
		},
		{
			key: 'city',
			label: text.t('ui.ws.field.city'),
			value: address.city,
			autocomplete: 'off',
			// The postal code fills in its place, or offers its places to choose (`AddressFields` does the same).
			suggest: (draft) => {
				const options = swissPlaces.of(draft.zip ?? '', address.country);
				return options?.length
					? { label: text.t('ui.ws.address.places_for', { zip: (draft.zip ?? '').trim() }), options }
					: null;
			},
			loading: () => swissPlaces.pending(),
		},
	];
	return {
		key: 'address',
		label: text.t('ui.ws.contacts.address'),
		kind: 'group',
		parts,
		value: groupValue(parts),
		display: formatAddress(address),
		place: formatAddress(address) || undefined,
		validate: (value) =>
			validPostcode(readAddress(value).zip, address.country) ? null : text.t('error.ws.invalid_zip'),
	};
}

/**
 * Reads the edited parts back. A street typed or autofilled with its number («Bahnhofstrasse 57») is split
 * when the house number is left empty.
 */
export function readAddress(value: string): Address {
	const parts = readGroup(value);
	const read = (key: string) => (parts[key] ?? '').trim();
	const street = read('houseNumber')
		? { street: read('street'), houseNumber: read('houseNumber') }
		: splitStreet(read('street'));
	return { ...street, zip: read('zip'), city: read('city') };
}

/** The language a party is addressed in. */
export function languageField(view: PartyView, text: FieldText): InlineFieldSpec {
	return {
		key: 'language',
		label: text.t('ui.ws.field.language'),
		value: view.party.language ?? '',
		kind: 'select',
		removable: true,
		options: contactLanguages.map((code) => ({ value: code, label: text.t(`ui.ws.language.${code}`) })),
	};
}

/** The projection of a party a page shows and edits: the general one, or the one for care in the Spitex. */
function projection(view: PartyView, purpose: ContactablePurpose): Contactable {
	return purpose === 'care' ? view.care : purpose === 'billing' ? view.billing : view.contactable;
}

/** Who a party is: the name, and the birthday of a person. */
export function identityFields(view: PartyView, text: FieldText): InlineFieldSpec[] {
	const required = (value: string) => (value ? null : text.t('ui.ws.inline.required'));
	const { identity } = view.aggregate;
	if (identity.kind === 'organization')
		return [
			{
				key: 'organizationName',
				label: text.t('ui.ws.field.company'),
				value: identity.organization.name,
				validate: required,
			},
		];
	const { birthday } = identity.person;
	return [
		{ key: 'firstName', label: text.t('ui.ws.field.first_name'), value: identity.person.firstName },
		{ key: 'lastName', label: text.t('ui.ws.field.last_name'), value: identity.person.lastName, validate: required },
		{
			key: 'birthday',
			label: text.t('ui.ws.field.birth_date'),
			value: birthday ?? '',
			kind: 'date',
			display: birthday ? text.date(birthday) : '',
			hint: birthday ? text.t('ui.ws.inline.age', { years: ageOn(birthday, today()) }) : undefined,
		},
	];
}

/**
 * The master-data rows of a party, in the order the artefacts show them. Phone, e-mail and address are the ones
 * `purpose` picks, so a client's file shows where the staff go. The contact page lists every contact point and
 * address in sections of their own (`ContactPoints`, `ContactAddresses`); its master data is who the party is.
 */
export function contactFields(
	view: PartyView,
	text: FieldText,
	purpose: ContactablePurpose = 'general',
): InlineFieldSpec[] {
	const contactable = projection(view, purpose);
	return [
		...identityFields(view, text),
		{
			key: 'phone',
			label: text.t('ui.ws.field.phone'),
			value: contactable.phone ?? '',
			copyValue: () => contactable.phone ?? undefined,
			kind: 'phone',
		},
		{
			key: 'mobile',
			label: text.t('ui.ws.field.mobile'),
			value: contactable.mobile ?? '',
			copyValue: () => contactable.mobile ?? undefined,
			kind: 'phone',
			removable: true,
		},
		{
			key: 'email',
			label: text.t('ui.email'),
			value: contactable.email ?? '',
			copyValue: () => contactable.email ?? undefined,
			kind: 'email',
			mail: contactable.email || undefined,
		},
		addressField(contactable.address ?? emptyAddress(), text),
		languageField(view, text),
	];
}

function isFormChannel(key: string): key is FormChannel {
	return (formChannels as readonly string[]).includes(key);
}

/** One edited row, as `AttributeList` hands it to `onsave`. */
export type FieldEdit = { key: string; value: string; label: string };

/**
 * Saves one edited master-data row on the record it was read from: the profile, the party, or the contact point
 * and the address that `purpose` shows. `null` when nothing was saved.
 */
export function savePartyField(
	workspace: Workspace,
	view: PartyView,
	edit: FieldEdit,
	purpose: ContactablePurpose = 'general',
): Promise<unknown> {
	const { key, value, label } = edit;
	const { api } = workspace;
	const { party, aggregate } = view;
	const { identity } = aggregate;
	const saved = { success: 'ui.ws.inline.saved', successParams: { field: label } };
	if (key === 'notes') return workspace.patch(api.parties, party, { notes: value }, label);
	if (key === 'language')
		return workspace.patch(api.parties, party, { language: isContactLanguage(value) ? value : null }, label);
	if (key === 'organizationName' && identity.kind === 'organization')
		return workspace.patch(api.partyOrganizations, identity.organization, { name: value }, label);
	if ((key === 'firstName' || key === 'lastName') && identity.kind === 'person')
		return workspace.patch(api.partyPeople, identity.person, { [key]: value }, label);
	if (key === 'birthday' && identity.kind === 'person')
		return workspace.patch(api.partyPeople, identity.person, { birthday: value || null }, label);
	const sources = contactableSources(aggregate, purpose);
	if (isFormChannel(key)) {
		const current = sources[key];
		if (current && value.trim())
			return workspace.patch(api.partyContactPoints, current, { value: value.trim() }, label);
		return workspace.run(() => writeContactPoint(api, party, key, value, current), {
			...saved,
			undo: current ? () => api.partyContactPoints.restore(current) : undefined,
		});
	}
	if (key === 'address') {
		const current = sources.address;
		const next = readAddress(value);
		if (current && (next.street || next.zip || next.city))
			return workspace.patch(api.partyAddresses, current, next, label);
		return workspace.run(() => writeAddress(api, party, next, current), {
			...saved,
			undo: current ? () => api.partyAddresses.restore(current) : undefined,
		});
	}
	return Promise.resolve(null);
}
