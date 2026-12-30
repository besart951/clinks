import { newId } from '@clinks/domain/ids';

type PartyInput = {
	firstName?: string;
	lastName?: string;
	/** Given for an organisation instead of a first and last name. */
	organization?: string;
	email?: string;
	phone?: string;
	address?: { street: string; houseNumber: string; zip: string; city: string };
	notes?: string;
};

/** The sync operations for a party with its profile and the ways to reach it, as a device uploads them. */
export function partyOps(id: string, input: PartyInput) {
	const put = (table: string, data: Record<string, unknown>, rowId = newId<string>()) => ({
		op: 'PUT',
		table,
		id: rowId,
		data,
	});
	const point = (channel: string, value: string) =>
		put('party_contact_points', {
			party_id: id,
			channel,
			context: 'private',
			employment_id: null,
			value,
			label: '',
			is_primary: 1,
		});
	const name = input.organization ?? `${input.firstName ?? ''} ${input.lastName ?? ''}`.trim();
	return [
		put(
			'parties',
			{ kind: input.organization ? 'organization' : 'person', display_name: name, notes: input.notes ?? '' },
			id,
		),
		input.organization
			? put(
					'party_organizations',
					{ party_id: id, name: input.organization, legal_form: '', uid_number: '', vat_number: '', industry: '' },
					id,
				)
			: put(
					'party_people',
					{
						party_id: id,
						first_name: input.firstName ?? '',
						last_name: input.lastName ?? '',
						salutation: '',
						title: '',
						birthday: null,
						gender: '',
					},
					id,
				),
		...(input.email ? [point('email', input.email)] : []),
		...(input.phone ? [point('phone', input.phone)] : []),
		...(input.address
			? [
					put('party_addresses', {
						party_id: id,
						context: 'private',
						employment_id: null,
						street: input.address.street,
						house_number: input.address.houseNumber,
						zip: input.address.zip,
						city: input.address.city,
						country: 'CH',
						extra: '',
						is_primary: 1,
					}),
				]
			: []),
	];
}
