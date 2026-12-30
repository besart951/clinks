import { bufferedWindow } from './time-window.ts';
import type { AvailabilityInput, BusyInterval, PublicTimeSlot } from './booking.ts';
import { computeDaySlots, zurichDate } from './availability.ts';

export const holdDurationMs = 10 * 60_000;
export const bookingCodeAttempts = 5;
export const canResendCode = (count: number, sent: number, now: number) => count < 2 && now - sent >= 60_000;
type Times = Pick<PublicTimeSlot, 'startsAt' | 'endsAt'>;
type Selection = Pick<PublicTimeSlot, 'startsAt' | 'assigneeId'>;
type Buffers = Pick<AvailabilityInput['type'], 'bufferAfterMinutes' | 'bufferBeforeMinutes'>;
export type Reservation = { assigneeId: string; effectiveStart: Date; effectiveEnd: Date };

export function reservationBounds(slot: Times, type?: Buffers) {
	const { start, end } = bufferedWindow(Date.parse(slot.startsAt), Date.parse(slot.endsAt), type);
	return { effectiveStart: new Date(start), effectiveEnd: new Date(end) };
}
export function reservedTime(slot: Times & Selection, type?: Buffers): BusyInterval {
	const { effectiveStart, effectiveEnd } = reservationBounds(slot, type);
	return { assigneeId: slot.assigneeId, startsAt: effectiveStart.toISOString(), endsAt: effectiveEnd.toISOString() };
}

export function conflictsWithAbsence(held: readonly Reservation[], absences: readonly BusyInterval[]) {
	return held.some((r) =>
		absences.some(
			(v) =>
				v.assigneeId === r.assigneeId &&
				Date.parse(v.startsAt) < +r.effectiveEnd &&
				Date.parse(v.endsAt) > +r.effectiveStart,
		),
	);
}

export function availableSlot(input: AvailabilityInput, request: Selection) {
	const startsAt = new Date(request.startsAt).toISOString();
	return computeDaySlots(input, zurichDate(startsAt), request.assigneeId).slots.find(
		(s) => s.startsAt === startsAt && s.assigneeId === request.assigneeId,
	);
}

export function allowsSeries(type: Pick<AvailabilityInput['type'], 'allowSeries' | 'maxSeriesCount'>, count: number) {
	return count === 1 || (count > 1 && type.allowSeries && count <= type.maxSeriesCount);
}

/** A patient cannot attend two appointments at once. Each therapist also needs their own buffers. */
export function requestedSlots(input: AvailabilityInput, requests: readonly Selection[]) {
	const slots: PublicTimeSlot[] = [];
	const busy: BusyInterval[] = [...input.busy];
	for (const request of requests.toSorted((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))) {
		const slot = availableSlot({ ...input, busy }, request);
		const previous = slots.at(-1);
		if (!slot || (previous && slot.startsAt < previous.endsAt)) return null;
		slots.push(slot);
		busy.push(reservedTime(slot, input.type));
	}
	return slots;
}

export function cutoffAt(startsAt: string, hours: number) {
	return new Date(Date.parse(startsAt) - hours * 3_600_000).toISOString();
}

export function canSelfManage(visit: { status: string; startsAt: string; cutoffAt: string }, now: number) {
	return (
		(visit.status === 'planned' || visit.status === 'confirmed') &&
		now <= Date.parse(visit.cutoffAt) &&
		Date.parse(visit.startsAt) > now
	);
}

type Appointment = { appointmentId: string; assigneeId: string | null; startsAt: string; status: string };

export type BookingChange =
	{ kind: 'cancel'; appointmentId?: string } | { kind: 'reschedule'; appointmentId: string; slot: Selection };

export function selfServiceStatus(visit: Pick<Appointment, 'status' | 'startsAt'>, cutoffHours: number, now: number) {
	const cutoff = cutoffAt(visit.startsAt, cutoffHours);
	return { cutoffAt: cutoff, canSelfManage: canSelfManage({ ...visit, cutoffAt: cutoff }, now) };
}

/** Validate the whole request before changing the first visit. Replays produce no new notifications. */
export function reviewBookingChange(
	visits: readonly Appointment[],
	request: BookingChange,
	cutoffHours: number,
	now: number,
): { error: 'missing' | 'cutoff' } | { appointmentIds: ReadonlySet<string> } {
	const selected =
		request.appointmentId !== undefined
			? visits.filter((v) => v.appointmentId === request.appointmentId)
			: visits.filter((v) => v.status !== 'cancelled' && Date.parse(v.startsAt) > now);
	if (request.appointmentId !== undefined && !selected.length) return { error: 'missing' };
	const appointmentIds = new Set<string>();
	for (const visit of selected) {
		if (request.kind === 'cancel' && visit.status === 'cancelled') continue;
		if (!selfServiceStatus(visit, cutoffHours, now).canSelfManage) return { error: 'cutoff' };
		if (
			request.kind === 'reschedule' &&
			Date.parse(visit.startsAt) === Date.parse(request.slot.startsAt) &&
			visit.assigneeId === request.slot.assigneeId
		)
			continue;
		appointmentIds.add(visit.appointmentId);
	}
	return { appointmentIds };
}
