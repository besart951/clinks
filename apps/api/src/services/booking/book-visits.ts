import { type HoldInput } from '@clinks/contracts/booking';
import type { Tx } from '@clinks/db/scope';
import { uuid } from '../../crypto.ts';
import { missing } from './booking-errors.ts';
import { type Visit } from './outcome.ts';
import { bookingPatient } from './patient.ts';
import { type Hold, reservationIds } from './reservations.ts';

export async function bookVisits(tx: Tx, tenantId: string, hold: Hold, input: HoldInput, manual: boolean, now: Date) {
	const reservations = await reservationIds(tx, hold);
	const { partyId, addressMismatchWarning } = await bookingPatient(tx, tenantId, input);
	const type = await tx.selectFrom('bookingTypes').selectAll().where('id', '=', hold.bookingTypeId).executeTakeFirst();
	if (!type) throw missing();
	const seriesId = hold.slots.length > 1 ? uuid() : null,
		visits: Visit[] = [];

	for (const [index, slot] of hold.slots.entries()) {
		const appointment = await tx
			.insertInto('appointments')
			.values({
				id: uuid(),
				tenantId,
				kind: 'physio',
				status: manual ? 'planned' : 'confirmed',
				title: type.name,
				partyId,
				assigneeId: slot.assigneeId,
				startsAt: slot.startsAt,
				endsAt: slot.endsAt,
				seriesId,
				service: type.service,
				bookingTypeId: type.id,
				bookingSource: 'online',
				bookingApprovalStatus: manual ? 'pending' : null,
				bookingMeta: JSON.stringify({
					hasPrescription: input.hasPrescription ?? null,
					payerKind: input.payerKind ?? null,
					note: input.note ?? '',
					addressMismatchWarning,
					sourceHoldId: hold.id,
				}),
				arrivalWindow: null,
				billedInvoiceId: null,
			})
			.returningAll()
			.executeTakeFirstOrThrow();
		visits.push(appointment);
		await tx
			.updateTable('auth.bookingSlotReservations')
			.set({ holdId: null, appointmentId: appointment.id, expiresAt: null })
			.where('id', '=', reservations[index])
			.execute();
		await tx
			.insertInto('auth.bookingRecipients')
			.values({ appointmentId: appointment.id, tenantId, email: hold.emailNormalized })
			.execute();
	}
	await tx
		.updateTable('auth.bookingHolds')
		.set({ consumedAt: now, payloadJson: '{}' })
		.where('id', '=', hold.id)
		.execute();

	return { visits, partyId, seriesId };
}
