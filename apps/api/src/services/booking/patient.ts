import { type HoldInput } from '@clinks/contracts/booking';
import type { Tx } from '@clinks/db/scope';
import { matchBookingPatient } from '@clinks/domain/booking-patient';
import { sql } from 'kysely';
import { uuid } from '../../crypto.ts';
import { updateBookingContacts } from './patient-contacts.ts';

async function register(tx: Tx, tenantId: string, partyId: string, email: string, input: HoldInput) {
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

async function ensurePatientRole(tx: Tx, tenantId: string, partyId: string) {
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
}

export async function bookingPatient(tx: Tx, tenantId: string, input: HoldInput) {
	const email = input.email.trim().toLowerCase();
	const matches = await tx
		.selectFrom('party_contact_points as point')
		.innerJoin('party_people as person', 'person.partyId', 'point.partyId')
		.innerJoin('parties', 'parties.id', 'person.partyId')
		.select(['person.partyId', 'person.firstName', 'person.lastName', 'person.birthday'])
		.distinct()
		.where('point.tenantId', '=', tenantId)
		.where('parties.archived', '=', false)
		.where('point.channel', '=', 'email')
		.where(sql<boolean>`lower(trim(point.value))=${email}`)
		.execute();

	const { existing, mismatch } = matchBookingPatient(matches, input);
	const partyId = existing?.partyId ?? uuid();
	if (!existing) await register(tx, tenantId, partyId, email, input);
	await ensurePatientRole(tx, tenantId, partyId);
	const changed = await updateBookingContacts(tx, tenantId, partyId, input);
	return { partyId, addressMismatchWarning: mismatch || changed };
}
