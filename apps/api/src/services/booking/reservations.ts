import type { Database } from '@clinks/db/schema';
import type { Tx } from '@clinks/db/scope';
import { sql, type Selectable } from 'kysely';
import { ApiError } from '../../errors.ts';
import { vacationSlots } from './availability.ts';
import { conflict } from './booking-errors.ts';
import { conflictsWithAbsence } from '@clinks/domain/booking-reservations';

export async function emailLimitLock(tx: Tx, tenantId: string, email: string) {
	await sql`select pg_advisory_xact_lock(hashtextextended(${tenantId + ':booking:' + email},0))`.execute(tx);
}
export function bookingConflict(error: unknown): never {
	if ((error as { code?: string }).code === '23P01') throw conflict();
	throw error;
}
export type Hold = Selectable<Database['auth.bookingHolds']>;
export const expire = () => new ApiError(410, 'error.booking.hold_expired');

/** Match one locked reservation to each requested slot before changing any appointment. */
export async function reservationIds(tx: Tx, hold: Hold) {
	const locks = await tx
		.selectFrom('auth.bookingSlotReservations')
		.selectAll()
		.where('holdId', '=', hold.id)
		.where('releasedAt', 'is', null)
		.forUpdate()
		.execute();
	if (locks.length !== hold.slots.length) throw expire();

	if (!locks.length) throw expire();
	// Recheck the reserved time including its buffers, even if the practice reduced its booking horizon.
	const first = Math.min(...locks.map((lock) => +lock.effectiveStart));
	const last = Math.max(...locks.map((lock) => +lock.effectiveEnd));
	const away = await vacationSlots(tx, new Date(first - 86400000), new Date(last + 86400000));
	if (conflictsWithAbsence(locks, away)) throw conflict();
	return hold.slots.map((slot) => {
		const index = locks.findIndex(
			(row) =>
				row.assigneeId === slot.assigneeId &&
				+row.effectiveStart <= Date.parse(slot.startsAt) &&
				+row.effectiveEnd >= Date.parse(slot.endsAt),
		);
		if (index === -1) throw expire();
		return locks.splice(index, 1)[0].id;
	});
}

export async function releaseExpired(tx: Tx, now: Date) {
	await tx
		.deleteFrom('auth.bookingHolds')
		.where('expiresAt', '<', new Date(now.valueOf() - 86400000))
		.execute();
	return tx
		.updateTable('auth.bookingSlotReservations')
		.set({ releasedAt: now })
		.where('releasedAt', 'is', null)
		.where('holdId', 'is not', null)
		.where('expiresAt', '<=', now)
		.execute();
}
