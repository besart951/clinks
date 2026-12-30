import type { Tx } from '@clinks/db/scope';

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
