import type { Tx } from '@clinks/db/scope';
import { type HoldInput } from '@clinks/contracts/booking';
import { translate } from '../../i18n.ts';
import { practiceLocale } from './catalog.ts';
import { uuid } from '../../crypto.ts';
import { bookingContactChanges } from '@clinks/domain/booking-patient';

/** Only private postal addresses take part in the booking comparison. */
export async function updateBookingContacts(tx: Tx, tenantId: string, partyId: string, input: HoldInput) {
	const phones = await tx
		.selectFrom('party_contact_points')
		.select('value')
		.where('partyId', '=', partyId)
		.where('channel', 'in', ['phone', 'mobile'])
		.execute();
	const addresses = await tx
		.selectFrom('party_addresses')
		.select(['street', 'houseNumber', 'zip', 'city'])
		.where('partyId', '=', partyId)
		.where('context', '=', 'private')
		.execute();

	const { phone, address, mismatch } = bookingContactChanges(input, phones, addresses);
	const label = mismatch ? translate(await practiceLocale(tx, tenantId), 'ui.ws.booking.source_label') : '';
	if (phone)
		await tx
			.insertInto('party_contact_points')
			.values({
				id: uuid(),
				tenantId,
				partyId,
				channel: 'phone',
				context: 'private',
				...phone,
				label: phone.isPrimary ? '' : label,
			})
			.execute();
	if (address)
		await tx
			.insertInto('party_addresses')
			.values({
				id: uuid(),
				tenantId,
				partyId,
				context: 'private',
				...input.address,
				label: address.isPrimary ? '' : label,
				...address,
			})
			.execute();
	return mismatch;
}
