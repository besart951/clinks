import type { Address } from '@clinks/domain/address';
import { formatAddress, isDomesticAddress, splitStreet, validPostcode } from '@clinks/domain/address';
import { groupValue, readGroup, type InlineFieldSpec, type InlinePart } from '@clinks/ui/kit/inline-edit';
import { swissPlaces } from './places.svelte.ts';

/** Street, house number, postal code and city as one row that edits in four inputs. */
export function addressField(
	address: Address,
	text: { t: (key: string, params?: Record<string, string | number>) => string },
): InlineFieldSpec {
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
