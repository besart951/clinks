import { emptyAddress } from '@clinks/domain/address';
import { contactLanguages } from '@clinks/domain/contacts';
import { ageOn, today } from '@clinks/domain/dates';
import { type Contactable, type ContactablePurpose } from '@clinks/domain/party-contactable';
import type { CalendarDate } from '@clinks/domain/records';
import { type InlineFieldSpec } from '@clinks/ui/kit/inline-edit';
import type { PartyView } from '../../data/parties/directory.ts';
import { addressField } from '../address/address-field.ts';
export interface FieldText {
	t: (key: string, params?: { [name: string]: string | number }) => string;
	date: (value: CalendarDate) => string;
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
