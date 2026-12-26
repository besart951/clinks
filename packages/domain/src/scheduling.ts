import { addDays, atTime, isoWeekday, minutesOfDay, minutesToTime, timeToMinutes } from './dates.ts';
import type { Appointment, ArrivalWindow } from './appointments.ts';
import type { Slot as FreeSlot } from './spitex-capacity.ts';
import type { CalendarDate } from './records.ts';
import type { AppointmentId, UserId } from './ids.ts';

type Slot = Pick<Appointment, 'id' | 'start' | 'end' | 'assigneeId' | 'status'>;

export function overlaps(left: Pick<Appointment, 'start' | 'end'>, right: Pick<Appointment, 'start' | 'end'>): boolean {
	return new Date(left.start) < new Date(right.end) && new Date(right.start) < new Date(left.end);
}

/** Active appointments of the same person that collide with the candidate. */
export function conflictsFor(candidate: Slot, others: readonly Slot[]): Slot[] {
	if (!candidate.assigneeId || candidate.status === 'cancelled') return [];
	return others.filter(
		(other) =>
			other.id !== candidate.id &&
			other.assigneeId === candidate.assigneeId &&
			other.status !== 'cancelled' &&
			overlaps(candidate, other),
	);
}

export function withinArrivalWindow(start: string, window: ArrivalWindow | null): boolean {
	if (!window) return true;
	const value = minutesOfDay(start);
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

/** Automatic planning considers flexible visits last. The date anchor is never an arrival preference. */
function startRange(visit: Pick<Appointment, 'start' | 'arrivalWindow' | 'durationOnly'>) {
	if (visit.durationOnly) return { from: 0, to: 1439, planned: 8 * 60 };
	const planned = minutesOfDay(visit.start);
	return visit.arrivalWindow
		? { from: timeToMinutes(visit.arrivalWindow.from), to: timeToMinutes(visit.arrivalWindow.to), planned }
		: { from: planned, to: planned, planned };
}

/**
 * Free start for a visit inside its arrival window that does not collide with the staff member's day: the planned
 * time when it is inside the window and free, otherwise the free time closest to it, in steps of 5 minutes.
 */
export function firstFreeStart(
	visit: Pick<Appointment, 'start' | 'end' | 'arrivalWindow' | 'durationOnly'>,
	date: CalendarDate,
	assigneeId: UserId,
	day: readonly Slot[],
	free?: readonly FreeSlot[],
): string | null {
	const duration = (new Date(visit.end).getTime() - new Date(visit.start).getTime()) / 60_000;
	const range = startRange(visit);
	const preferred = Math.min(range.to, Math.max(range.from, range.planned));
	const options: number[] = [];
	for (let minutes = range.from; minutes <= range.to; minutes += 5) options.push(minutes);
	if (!options.includes(preferred)) options.push(preferred);
	options.sort((left, right) => Math.abs(left - preferred) - Math.abs(right - preferred) || left - right);
	for (const minutes of options) {
		const start = atTime(date, minutesToTime(minutes));
		const end = new Date(new Date(start).getTime() + duration * 60_000).toISOString();
		if (free && !free.some((slot) => slot.start <= Date.parse(start) && slot.end >= Date.parse(end))) continue;
		const candidate = { id: 'candidate' as AppointmentId, start, end, assigneeId, status: 'planned' as const };
		if (conflictsFor(candidate, day).length === 0) return start;
	}
	return null;
}

/** Assigns visits to the people who are free inside each visit's arrival window. */
export function planAssignments(
	open: readonly Appointment[],
	day: readonly Appointment[],
	staff: readonly UserId[],
	date: CalendarDate,
	availability?: readonly { userId: string; free: readonly FreeSlot[] }[],
) {
	const planned = [...day];
	const result: { visit: Appointment; assigneeId: UserId; start: string }[] = [];
	const load = new Map(staff.map((id) => [id, planned.filter((row) => row.assigneeId === id).length]));
	// The least room first: fixed times, then narrow windows, so a wide window does not take a narrow one's slot.
	const order = [...open].sort((left, right) => {
		const a = startRange(left);
		const b = startRange(right);
		return a.to - a.from - (b.to - b.from) || a.from - b.from || left.start.localeCompare(right.start);
	});
	for (const visit of order) {
		const candidates = [...staff].sort((left, right) => (load.get(left) ?? 0) - (load.get(right) ?? 0));
		for (const assigneeId of candidates) {
			const free = availability ? (availability.find((p) => p.userId === assigneeId)?.free ?? []) : undefined;
			if (free && !free.length) continue;
			const start = firstFreeStart(visit, date, assigneeId, planned, free);
			if (!start) continue;
			const end = new Date(
				new Date(start).getTime() + (new Date(visit.end).getTime() - new Date(visit.start).getTime()),
			).toISOString();
			planned.push({ ...visit, assigneeId, start, end });
			load.set(assigneeId, (load.get(assigneeId) ?? 0) + 1);
			result.push({ visit, assigneeId, start });
			break;
		}
	}
	return result;
}
