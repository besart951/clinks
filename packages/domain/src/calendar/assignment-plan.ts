import type { Appointment } from './appointments.ts';
import type { UserId } from '../shared/ids.ts';
import type { CalendarDate } from '../shared/records.ts';
import { atTime, minutesToTime, minutesOfDay, timeToMinutes, type TimeSlot } from '../shared/dates.ts';
import { wallMinutesIn, zonedDays } from '../shared/zoned-day.ts';

type Visit = Pick<Appointment, 'start' | 'end' | 'arrivalWindow' | 'durationOnly'>;
type Occupancy = Pick<Appointment, 'start' | 'end' | 'assigneeId' | 'status'>;
type Availability = { userId: string; free: readonly TimeSlot[] };

/** The calendar defaults to the viewer's day. Staff capacity is tied to a named office zone. */
function planningDay(date: CalendarDate, timeZone?: string) {
	if (!timeZone)
		return {
			minute: minutesOfDay,
			instants: (minute: number) => [Date.parse(atTime(date, minutesToTime(minute)))],
		};
	const day = zonedDays(timeZone)(date);
	return { minute: wallMinutesIn(timeZone), instants: day.instants };
}
type Clock = ReturnType<typeof planningDay>;
/** Automatic planning considers flexible visits last. The date anchor is never an arrival preference. */
function startRange(visit: Visit, clock: Clock) {
	if (visit.durationOnly) return { from: 0, to: 1439, planned: 8 * 60 };
	const planned = clock.minute(visit.start);
	return visit.arrivalWindow
		? { from: timeToMinutes(visit.arrivalWindow.from), to: timeToMinutes(visit.arrivalWindow.to), planned }
		: { from: planned, to: planned, planned };
}

/** Try the requested time first, then the nearest free five-minute step. */
function preferredStarts(range: ReturnType<typeof startRange>) {
	const preferred = Math.min(range.to, Math.max(range.from, range.planned));
	const options: number[] = [];
	for (let minutes = range.from; minutes <= range.to; minutes += 5) options.push(minutes);
	if (!options.includes(preferred)) options.push(preferred);
	options.sort((left, right) => Math.abs(left - preferred) - Math.abs(right - preferred) || left - right);

	return options;
}

function busySlots(day: readonly Occupancy[]) {
	const occupied = new Map<UserId, TimeSlot[]>();
	for (const row of day) {
		if (!row.assigneeId || row.status === 'cancelled') continue;
		const slots = occupied.get(row.assigneeId) ?? [];
		slots.push({ start: Date.parse(row.start), end: Date.parse(row.end) });
		occupied.set(row.assigneeId, slots);
	}
	return occupied;
}

function chooseStart(
	duration: number,
	options: readonly number[],
	clock: Clock,
	busy: readonly TimeSlot[],
	free?: readonly TimeSlot[],
) {
	if (duration <= 0 || !Number.isFinite(duration)) return null;
	for (const minutes of options) {
		for (const start of clock.instants(minutes)) {
			const end = start + duration;
			if (free && !free.some((slot) => slot.start <= start && slot.end >= end)) continue;
			if (!busy.some((slot) => slot.start < end && start < slot.end)) return { start, end };
		}
	}
	return null;
}

export function firstFreeStart(
	visit: Visit,
	date: CalendarDate,
	assigneeId: UserId,
	day: readonly Occupancy[],
	free?: readonly TimeSlot[],
	timeZone?: string,
): string | null {
	const clock = planningDay(date, timeZone);
	const slot = chooseStart(
		Date.parse(visit.end) - Date.parse(visit.start),
		preferredStarts(startRange(visit, clock)),
		clock,
		busySlots(day).get(assigneeId) ?? [],
		free,
	);
	return slot ? new Date(slot.start).toISOString() : null;
}

/** Prioritise the least flexible visits, then pick the least loaded available person. */
export function planAssignments<T extends Visit>(
	open: readonly T[],
	day: readonly Occupancy[],
	staff: readonly UserId[],
	date: CalendarDate,
	availability?: readonly Availability[],
	timeZone?: string,
) {
	const clock = planningDay(date, timeZone);
	const occupied = busySlots(day);
	const schedule = availability ? new Map(availability.map((p) => [p.userId, p.free])) : null;
	const people = [...new Set(staff)].map((id) => ({
		id,
		busy: occupied.get(id) ?? [],
		free: schedule ? (schedule.get(id) ?? []) : undefined,
	}));
	const result: { visit: T; assigneeId: UserId; start: string }[] = [];
	const order = open
		.map((visit) => ({ visit, range: startRange(visit, clock) }))
		.sort(
			({ visit: left, range: a }, { visit: right, range: b }) =>
				a.to - a.from - (b.to - b.from) || a.from - b.from || left.start.localeCompare(right.start),
		);
	for (const { visit, range } of order) {
		const options = preferredStarts(range);
		const duration = Date.parse(visit.end) - Date.parse(visit.start);
		for (const { id, busy, free } of people.toSorted((a, b) => a.busy.length - b.busy.length)) {
			if (free && !free.length) continue;
			const slot = chooseStart(duration, options, clock, busy, free);
			if (!slot) continue;
			busy.push(slot);
			result.push({ visit, assigneeId: id, start: new Date(slot.start).toISOString() });
			break;
		}
	}
	return result;
}
