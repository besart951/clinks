import { type ManageBooking } from '@clinks/contracts/booking';
import { type PublicBookingRepository } from '../../data/booking/public.ts';
import type { ApplyVisits } from './booking-actions.ts';
import {
	availableSlot,
	reviewBookingChange,
	selfServiceStatus,
	type BookingChange,
} from '@clinks/domain/booking-reservations';
import type { BookingContext } from './public-state.ts';

export function manageOperations(
	ctx: Pick<BookingContext, 'data' | 'input' | 'now' | 'reject' | 'save' | 'store'>,
	applyVisits: ApplyVisits,
): Pick<PublicBookingRepository, 'manage' | 'cancel' | 'reschedule'> {
	const reject: BookingContext['reject'] = ctx.reject;
	const { data, save, input, now, store } = ctx;

	function booking(token: string) {
		const snapshot = data();
		const record = snapshot.bookings.find((b) => b.token === token);
		if (!record) reject(404, 'error.ws.not_found');
		const practice = store.read(record.tenant);
		if (!practice) reject(404, 'error.ws.not_found');
		return { snapshot, record, practice };
	}

	async function change(token: string, request: BookingChange) {
		const { snapshot, record, practice } = booking(token);
		const { cancellationCutoffHours } = practice.settings;
		const stamp = now();
		const decision = reviewBookingChange(record.visits, request, cancellationCutoffHours, stamp);
		if ('error' in decision) {
			if (decision.error === 'missing') reject(404, 'error.ws.not_found');
			reject(409, 'error.booking.cutoff');
		}
		const visits = record.visits.filter((v) => decision.appointmentIds.has(v.appointmentId));
		if (!visits.length) return;
		if (request.kind === 'reschedule') {
			if (!practice.settings.enabled) reject(404, 'error.ws.not_found');
			const state = input(practice, record.tenant, record.typeId, snapshot, request.appointmentId);
			const selected = availableSlot(state, request.slot);
			if (!selected) reject(409, 'error.booking.slot_unavailable');
			Object.assign(visits[0], selected);
		} else {
			for (const visit of visits) visit.status = 'cancelled';
		}
		for (const visit of visits) Object.assign(visit, selfServiceStatus(visit, cancellationCutoffHours, stamp));
		await applyVisits(record.tenant, visits);
		save(snapshot);
	}

	return {
		async manage(token): Promise<ManageBooking> {
			const { record, practice } = booking(token);
			if (!practice.brand) reject(404, 'error.ws.not_found');
			const stamp = now();
			return {
				appointments: record.visits.map((visit) => ({
					...visit,
					...selfServiceStatus(visit, practice.settings.cancellationCutoffHours, stamp),
				})),
				practiceName: practice.brand.name,
				phone: practice.settings.publicPhone,
				slugOrToken: practice.settings.slug ?? practice.settings.publicToken,
				typeId: record.typeId,
			};
		},
		cancel: (token, appointmentId) => change(token, { kind: 'cancel', appointmentId }),
		reschedule: (token, appointmentId, slot) => change(token, { kind: 'reschedule', appointmentId, slot }),
	};
}
