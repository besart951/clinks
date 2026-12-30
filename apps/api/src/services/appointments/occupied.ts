import type { Tx } from '@clinks/db/scope';

interface Interval {
	startsAt: Date;
	endsAt: Date;
}

/** Half-open intervals allow a second appointment to begin when the first one ends. */
export function overlappingAppointments(tx: Tx, tenantId: string, interval: Interval) {
	return tx
		.selectFrom('appointments')
		.where('tenantId', '=', tenantId)
		.where('status', '!=', 'cancelled')
		.where('startsAt', '<', interval.endsAt)
		.where('endsAt', '>', interval.startsAt);
}

/** Include online buffers and unexpired holds. Only select the details needed by each planner. */
export function activeReservations(tx: Tx, tenantId: string, interval: Interval, now: Date) {
	return tx
		.selectFrom('auth.bookingSlotReservations')
		.where('tenantId', '=', tenantId)
		.where('releasedAt', 'is', null)
		.where((eb) => eb.or([eb('expiresAt', 'is', null), eb('expiresAt', '>', now)]))
		.where('effectiveStart', '<', interval.endsAt)
		.where('effectiveEnd', '>', interval.startsAt);
}
