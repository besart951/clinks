import { wallMinutesIn } from '../shared/zoned-day.ts';
import { addDays, atTime, isoWeekday, minutesOfDay, timeToMinutes } from '../shared/dates.ts';
import type { CalendarDate } from '../shared/records.ts';
import type { Appointment, ArrivalWindow } from './appointments.ts';

type Slot = Pick<Appointment, 'id' | 'start' | 'end' | 'assigneeId' | 'status'>;

export function overlaps(left: Pick<Appointment, 'start' | 'end'>, right: Pick<Appointment, 'start' | 'end'>): boolean {
	return new Date(left.start) < new Date(right.end) && new Date(right.start) < new Date(left.end);
}

/** Active appointments of the same person that collide with the candidate. */
export function conflictsFor<T extends Slot>(candidate: Slot, others: readonly T[]): T[] {
	if (!candidate.assigneeId || candidate.status === 'cancelled') return [];
	return others.filter(
		(other) =>
			other.id !== candidate.id &&
			other.assigneeId === candidate.assigneeId &&
			other.status !== 'cancelled' &&
			overlaps(candidate, other),
	);
}

export function withinArrivalWindow(start: string, window: ArrivalWindow | null, timeZone?: string): boolean {
	if (!window) return true;
	const value = timeZone ? wallMinutesIn(timeZone)(start) : minutesOfDay(start);
	return value >= timeToMinutes(window.from) && value <= timeToMinutes(window.to);
}

export interface SeriesRequest {
	firstDate: CalendarDate;
	time: string;
	durationMinutes: number;
	weekdays: number[];
	count: number;
}

/** Dates and times for a treatment series on the chosen ISO weekdays (1 = Monday). */
export function seriesSlots(request: SeriesRequest): { start: string; end: string }[] {
	const slots: { start: string; end: string }[] = [];
	if (request.weekdays.length === 0 || request.count <= 0) return slots;
	let date = request.firstDate;
	for (let guard = 0; slots.length < request.count && guard < 366; guard++) {
		if (request.weekdays.includes(isoWeekday(date))) {
			const start = atTime(date, request.time);
			slots.push({ start, end: new Date(new Date(start).getTime() + request.durationMinutes * 60_000).toISOString() });
		}
		date = addDays(date, 1);
	}
	return slots;
}

export { planAssignments, firstFreeStart } from './assignment-plan.ts';
