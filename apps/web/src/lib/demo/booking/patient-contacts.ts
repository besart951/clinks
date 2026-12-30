import { newId, type TenantId, type PartyId } from '@clinks/domain/ids';
import type { HoldInput } from '@clinks/contracts/booking';
import { stamp, type Tables, type TableReader } from '../../data/database.ts';
import { bookingContactChanges } from '@clinks/domain/booking-patient';

export function addContactPoint(
	db: TableReader,
	tenantId: TenantId,
	partyId: PartyId,
	channel: 'phone' | 'email',
	value: string,
	isPrimary: boolean,
	label: string,
) {
	db.table('partyContactPoints').push(
		stamp<Tables['partyContactPoints']>({
			id: newId(),
			tenantId,
			partyId,
			context: 'private',
			channel,
			employmentId: null,
			label,
			isPrimary,
			value,
		}),
	);
}

export function updateBookingContacts(
	db: TableReader,
	tenantId: TenantId,
	partyId: PartyId,
	p: HoldInput,
	source: string,
) {
	const phones = db
		.table('partyContactPoints')
		.filter(
			(v) => v.tenantId === tenantId && v.partyId === partyId && (v.channel === 'phone' || v.channel === 'mobile'),
		);
	const addresses = db
		.table('partyAddresses')
		.filter((v) => v.tenantId === tenantId && v.partyId === partyId && v.context === 'private');
	const { phone, address, mismatch } = bookingContactChanges(p, phones, addresses);
	if (phone)
		addContactPoint(db, tenantId, partyId, 'phone', phone.value, phone.isPrimary, phone.isPrimary ? '' : source);
	if (address)
		db.table('partyAddresses').push(
			stamp<Tables['partyAddresses']>({
				id: newId(),
				tenantId,
				partyId,
				context: 'private',
				employmentId: null,
				...address,
				label: address.isPrimary ? '' : source,
				extra: '',
				country: 'CH',
				...p.address,
			}),
		);

	return mismatch;
}
