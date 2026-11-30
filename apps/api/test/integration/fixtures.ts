import { uuid } from '../../src/crypto.ts';

export interface PersonPartyOptions {
	id?: string;
	firstName?: string;
	lastName?: string;
	displayName?: string;
	email?: string;
	phone?: string;
	labels?: string[];
	notes?: string;
	language?: string | null;
	reminders?: boolean;
	archived?: number;
	address?: { street?: string; houseNumber?: string; zip?: string; city?: string; country?: string };
}

/** Sync operations to create a person party with identity, optional email/phone contact points and private address. */
export function personPartyOps(options: PersonPartyOptions = {}) {
	const id = options.id ?? uuid();
	const firstName = options.firstName ?? 'Lea';
	const lastName = options.lastName ?? 'Muster';
	const displayName = options.displayName ?? `${firstName} ${lastName}`.trim();
	const ops: Array<{ op: 'PUT'; table: string; id: string; data: Record<string, unknown> }> = [
		{
			op: 'PUT',
			table: 'parties',
			id,
			data: {
				kind: 'person',
				display_name: displayName,
				language: options.language ?? null,
				notes: options.notes ?? '',
				labels: JSON.stringify(options.labels ?? []),
				reminders: options.reminders ?? 1,
				archived: options.archived ?? 0,
			},
		},
		{
			op: 'PUT',
			table: 'party_people',
			id,
			data: {
				party_id: id,
				first_name: firstName,
				last_name: lastName,
				salutation: '',
				title: '',
				birthday: null,
				gender: '',
			},
		},
	];
	if (options.email !== undefined ? options.email !== '' : true) {
		const email = options.email ?? 'lea@example.ch';
		if (email) {
			ops.push({
				op: 'PUT',
				table: 'party_contact_points',
				id: uuid(),
				data: {
					party_id: id,
					channel: 'email',
					context: 'private',
					employment_id: null,
					value: email,
					label: '',
					is_primary: 1,
				},
			});
		}
	}
	if (options.phone) {
		ops.push({
			op: 'PUT',
			table: 'party_contact_points',
			id: uuid(),
			data: {
				party_id: id,
				channel: 'phone',
				context: 'private',
				employment_id: null,
				value: options.phone,
				label: '',
				is_primary: 1,
			},
		});
	}
	const addr = options.address ?? { street: 'Weg', houseNumber: '1', zip: '3000', city: 'Bern' };
	if (addr.street || addr.zip || addr.city) {
			ops.push({
				op: 'PUT',
				table: 'party_addresses',
				id: uuid(),
				data: {
					party_id: id,
					context: 'private',
					employment_id: null,
					street: addr.street ?? 'Weg',
					house_number: addr.houseNumber ?? '1',
					zip: addr.zip ?? '3000',
					city: addr.city ?? 'Bern',
					country: addr.country ?? 'CH',
					extra: '',
					is_primary: 1,
				},
			});
	}
	return { id, ops };
}

export const invoiceRow = (partyId: string, overrides: Record<string, unknown> = {}) => ({
	number: '',
	kind: 'invoice',
	party_id: partyId,
	issue_date: '2026-11-22',
	due_date: '2026-12-22',
	status: 'draft',
	lines: JSON.stringify([{ description: 'Beratung', quantity: 2, unitPrice: 12000, vatRate: 810 }]),
	payments: '[]',
	reminder_level: 0,
	notes: '',
	appointment_ids: '[]',
	service_from: '2026-11-02',
	service_to: '2026-11-20',
	...overrides,
});
