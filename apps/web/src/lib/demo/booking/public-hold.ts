import { holdInput, type HoldInput } from '@clinks/contracts/booking';
import { newId } from '@clinks/domain/ids';
import { type PublicBookingRepository } from '../../data/booking/public.ts';
import { allowsSeries, canResendCode, holdDurationMs, requestedSlots } from '@clinks/domain/booking-reservations';
import { usesBookingQuota, type BookingContext } from './public-state.ts';

export function holdOperations(
	ctx: Pick<BookingContext, 'data' | 'findHold' | 'input' | 'now' | 'practice' | 'reject' | 'save'>,
): Pick<PublicBookingRepository, 'hold' | 'resend'> {
	const reject: BookingContext['reject'] = ctx.reject;
	const { practice, data, save, input, findHold, now } = ctx;
	return {
		async hold(key, payload) {
			const { tenant, s } = practice(key);
			const d = data();
			const res = holdInput.safeParse(payload);
			if (!res.success || (s.settings.requireBirthday && !payload.birthday) || payload.website) reject(422);
			const p: HoldInput = res.data;
			const i = input(s, tenant, p.typeId, d);
			if (!allowsSeries(i.type, p.slots.length)) reject(422);
			const stamp = now();
			const email = p.email.trim().toLowerCase();
			const pending = d.holds
				.filter((h) => h.tenant === tenant && h.expires > stamp && h.email.trim().toLowerCase() === email)
				.reduce((sum, h) => sum + h.slots.length, 0);
			const booked = d.bookings
				.filter((b) => b.tenant === tenant && b.email === email)
				.flatMap((b) => b.visits)
				.filter((v) => usesBookingQuota(v, stamp)).length;
			if (pending + booked + p.slots.length > s.settings.maxOpenBookingsPerEmail) reject(429, 'error.booking.quota');
			const slots = requestedSlots(i, p.slots);
			if (!slots) reject(409, 'error.booking.slot_unavailable');
			const holdId = newId<string>();
			d.holds.push({
				patient: p,
				id: holdId,
				tenant,
				typeId: p.typeId,
				slots,
				buffers: { bufferBeforeMinutes: i.type.bufferBeforeMinutes, bufferAfterMinutes: i.type.bufferAfterMinutes },
				email,
				expires: stamp + holdDurationMs,
				attempts: 0,
				sent: stamp,
				resends: 0,
				fullName: p.firstName + ' ' + p.lastName,
				note: p.note ?? '',
			});
			save(d);
			return { holdId, expiresAt: new Date(stamp + holdDurationMs).toISOString() };
		},
		async resend(key, id) {
			const d = data();
			const h = findHold(d, key, id);
			if (!canResendCode(h.resends, h.sent, now())) reject(429);
			h.resends++;
			h.sent = now();
			save(d);
		},
	};
}
