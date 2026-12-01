import { sql } from 'kysely';
import type { Tx } from '@clinks/db/scope';
import { normalizeBookingPhone, type HoldInput } from '@clinks/contracts/booking';
import { translate } from '../../i18n.ts';
import { practiceLocale } from './catalog.ts';
import { uuid } from '../../crypto.ts';

export async function bookingPatient(tx: Tx, tenantId: string, input: HoldInput) {
	const email = input.email.trim().toLowerCase(),
		phone = normalizeBookingPhone(input.phone);
	// Shared family addresses are common. Never attach clinical data to an arbitrary other family member.
	const matches = await tx
		.selectFrom('party_contact_points as point')
		.innerJoin('party_people as person', 'person.partyId', 'point.partyId')
		.innerJoin('parties', 'parties.id', 'person.partyId')
		.select(['person.partyId', 'person.firstName', 'person.lastName', 'person.birthday'])
		.distinct()
		.where('parties.archived', '=', false)
		.where('point.channel', '=', 'email')
		.where(sql<boolean>`lower(trim(point.value))=${email}`)
		.execute();
	const normalized = (text: string) => text.normalize('NFC').trim().toLocaleLowerCase('de-CH');
	const exact = matches.filter(
		(p) =>
			normalized(p.firstName) === normalized(input.firstName) &&
			normalized(p.lastName) === normalized(input.lastName) &&
			(!p.birthday || !input.birthday || p.birthday === input.birthday),
	);
	const existing = exact.length === 1 ? exact[0] : null,
		partyId = existing?.partyId ?? uuid();
	if (!existing) {
		await tx
			.insertInto('parties')
			.values({ id: partyId, tenantId, kind: 'person', displayName: input.firstName + ' ' + input.lastName })
			.execute();
		await tx
			.insertInto('party_people')
			.values({
				id: partyId,
				tenantId,
				partyId,
				firstName: input.firstName,
				lastName: input.lastName,
				birthday: input.birthday ?? null,
			})
			.execute();
		await tx
			.insertInto('party_contact_points')
			.values({ id: uuid(), tenantId, partyId, channel: 'email', context: 'private', value: email, isPrimary: true })
			.execute();
	}
	await tx
		.insertInto('party_roles')
		.values({ id: uuid(), tenantId, partyId, role: 'patient' })
		.onConflict((c) => c.doNothing())
		.execute();
	await tx
		.insertInto('patient_facets')
		.values({ id: uuid(), tenantId, partyId })
		.onConflict((c) => c.doNothing())
		.execute();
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
	const addPhone = !phones.some((p) => normalizeBookingPhone(p.value) === phone);
	const addr = input.address;
	const addAddress = !addresses.some(
		(a) =>
			normalized(a.street) === normalized(addr.street) &&
			normalized(a.houseNumber) === normalized(addr.houseNumber) &&
			normalized(a.city) === normalized(addr.city) &&
			a.zip === addr.zip,
	);
	const hasPhoneDifference = phones.length > 0 && addPhone;
	const hasAddressDifference = addresses.length > 0 && addAddress;
	const label =
		hasPhoneDifference || hasAddressDifference
			? translate(await practiceLocale(tx, tenantId), 'ui.ws.booking.source_label')
			: '';
	if (addPhone)
		await tx
			.insertInto('party_contact_points')
			.values({
				id: uuid(),
				tenantId,
				partyId,
				channel: 'phone',
				context: 'private',
				value: phone,
				isPrimary: phones.length === 0,
				label: hasPhoneDifference ? label : '',
			})
			.execute();
	if (addAddress)
		await tx
			.insertInto('party_addresses')
			.values({
				id: uuid(),
				tenantId,
				partyId,
				context: 'private',
				...addr,
				label: hasAddressDifference ? label : '',
				isPrimary: addresses.length === 0,
			})
			.execute();
	return {
		partyId,
		addressMismatchWarning: hasPhoneDifference || hasAddressDifference || (!existing && matches.length > 0),
	};
}

/** Reminders and self-service messages go to the address verified for this booking. */
export async function bookingAddress(tx: Tx, appointmentId: string) {
	return (
		(
			await tx
				.selectFrom('auth.bookingRecipients')
				.select('email')
				.where('appointmentId', '=', appointmentId)
				.executeTakeFirst()
		)?.email ?? null
	);
}
