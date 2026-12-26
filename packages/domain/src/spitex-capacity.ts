import { vacationPart, type VacationPeriod } from './vacations.ts';
import type { Permission } from './modules.ts';
import type { CalendarDate, Timestamp } from './records.ts';
import { shiftDate, swissPublicHolidays, swissCantons } from './swiss-holidays.ts';
import { dailyTargetMinutes, weeklyTargetOn, type TargetSchedule } from './work-time.ts';
import { zonedDays } from './zoned-day.ts';

/** Weekday 1 is Monday. A window is an explicit confirmation for this one local week. */
export type ShiftWindow = { weekday: number; startMinute: number; endMinute: number };
export type DutyDay = {
	date: CalendarDate;
	target: number | null;
	absence: 'none' | 'half' | 'full';
	blockedHalf?: 'am' | 'pm';
};
export type DutyWeek = { userId: string; revision: number; windows: ShiftWindow[]; days: DutyDay[] };
export type CapacityPlan = { weekStart: CalendarDate; timeZone: string; people: DutyWeek[] };

export function capacityAccess(can: (permission: Permission) => boolean) {
	const read =
		can('spitex.read') && can('calendar.read') && (can('spitex.release') || can('team.manage') || can('time.approve'));
	return {
		read,
		write: read && (can('spitex.release') || can('team.manage')) && can('spitex.write') && can('calendar.write'),
	};
}

export function byWindow(a: ShiftWindow, b: ShiftWindow) {
	return a.weekday - b.weekday || a.startMinute - b.startMinute;
}

export function validWindows(windows: readonly ShiftWindow[]) {
	return [...windows].sort(byWindow).every(({ weekday, startMinute, endMinute }, index, rows) => {
		const previous = rows[index - 1];
		return (
			Number.isInteger(weekday) &&
			weekday >= 1 &&
			weekday <= 7 &&
			Number.isInteger(startMinute) &&
			startMinute >= 0 &&
			Number.isInteger(endMinute) &&
			endMinute <= 1440 &&
			startMinute < endMinute &&
			(!previous || previous.weekday !== weekday || previous.endMinute <= startMinute)
		);
	});
}

type WeekInputs = {
	vacations?: readonly VacationPeriod[];
	targets: TargetSchedule;
	fallback: number | null;
	days: readonly { date: CalendarDate; kind: string; half: boolean }[];
	accounts: readonly { year: number; canton: string | null }[];
};

/** Only the effect on capacity leaves the time account. No absence reason, notes or actual hours. */
export function dutyDays(weekStart: CalendarDate, input: WeekInputs): DutyDay[] {
	const holidays = new Set(
		input.accounts.flatMap(({ year, canton }) => {
			const code = swissCantons.find((c) => c === canton);
			return code ? swissPublicHolidays(code, year).map((h) => h.date) : [];
		}),
	);
	return Array.from({ length: 7 }, (_, index) => {
		const date = shiftDate(weekStart, index);
		const day = input.days.find((d) => d.date === date);
		const away = day ? day.kind !== 'work' : holidays.has(date);
		const weekly = input.targets.length ? weeklyTargetOn(input.targets, date) : input.fallback;
		const regular = weekly === null ? null : dailyTargetMinutes(date, weekly);
		// An approved interval also blocks weekend shifts, without charging extra days.
		const period = input.vacations?.find((v) => v.startsOn <= date && v.endsOn >= date);
		if (period) {
			const part = vacationPart(period, date);
			if (part === 'full' || holidays.has(date)) return { date, target: 0, absence: 'full' };
			return { date, target: regular === null ? null : Math.floor(regular / 2), absence: 'half', blockedHalf: part };
		}
		if (!away) return { date, target: regular, absence: 'none' };
		// The time account records a half day without saying which half. It cannot prove a particular gap.
		if (day?.half) return { date, target: regular === null ? null : Math.floor(regular / 2), absence: 'half' };
		return { date, target: 0, absence: 'full' };
	});
}

export type CapacityBooking = { assigneeId: string | null; start: Timestamp; end: Timestamp; status: string };
export type Slot = { start: number; end: number };
const minute = 60_000;

/** Count assigned time per visit, but subtract the union of busy intervals from confirmed hours. */
function union(intervals: Slot[]) {
	const ranges: Slot[] = [];
	let overlap = false;
	for (const slot of intervals.sort((a, b) => a.start - b.start)) {
		const last = ranges.at(-1);
		if (!last || last.end < slot.start) ranges.push({ ...slot });
		else {
			if (last.end > slot.start) overlap = true;
			last.end = Math.max(last.end, slot.end);
		}
	}
	return { ranges, overlap };
}
function gaps(shift: Slot, busy: Slot[]) {
	let start = shift.start;
	const result: Slot[] = [];
	for (const block of busy) {
		if (block.start >= shift.end) break;
		if (block.start > start) result.push({ start, end: block.start });
		start = Math.max(start, block.end);
		if (start >= shift.end) break;
	}
	if (start < shift.end) result.push({ start, end: shift.end });
	return result;
}
export type DayCapacity = DutyDay & {
	planned: number;
	overlap: boolean;
	busy: Slot[];
	free: Slot[];
	confirmed: boolean;
};

export function capacityTotals(days: readonly DayCapacity[]) {
	const planned = days.reduce((sum, day) => sum + day.planned, 0);
	const target = days.some((day) => day.target === null) ? null : days.reduce((sum, day) => sum + (day.target ?? 0), 0);
	return {
		target,
		planned,
		remaining: target === null ? null : target - planned,
		overlap: days.some((day) => day.overlap),
	};
}

export function teamCapacity(plan: CapacityPlan, appointments: readonly CapacityBooking[]) {
	const localDay = zonedDays(plan.timeZone);
	const week = Array.from({ length: 7 }, (_, index) => {
		const local = localDay(shiftDate(plan.weekStart, index));
		return { local, start: local.boundary(0, false), end: local.boundary(1440, false) };
	});
	const byAssignee = new Map<string, Slot[]>();
	for (const row of appointments) {
		if (row.status === 'cancelled' || !row.assigneeId) continue;
		const start = Date.parse(row.start),
			end = Date.parse(row.end);
		if (start >= week[6].end || end <= week[0].start) continue;
		const list = byAssignee.get(row.assigneeId) ?? [];
		list.push({ start, end });
		byAssignee.set(row.assigneeId, list);
	}
	return plan.people.map((person) => {
		const bookings = byAssignee.get(person.userId) ?? [];
		const days = person.days.map((day, i): DayCapacity => {
			const { start, end, local } = week[i];
			const busy = bookings
				.filter((slot) => slot.start < end && slot.end > start)
				.map((slot) => ({ start: Math.max(slot.start, start), end: Math.min(slot.end, end) }));
			const planned = Math.round(busy.reduce((sum, b) => sum + b.end - b.start, 0) / minute);
			const { overlap, ranges } = union(busy);
			const windows =
				day.absence === 'none' || day.blockedHalf ? person.windows.filter((w) => w.weekday === i + 1) : [];
			// Choose the narrower span if a clock repeats. A nonexistent time advances to the spring boundary.
			const shifts = windows
				.map((w) => ({
					start: local.boundary(day.blockedHalf === 'am' ? Math.max(720, w.startMinute) : w.startMinute, true),
					end: local.boundary(day.blockedHalf === 'pm' ? Math.min(720, w.endMinute) : w.endMinute, false),
				}))
				.filter((w) => w.start < w.end);
			const free = union(shifts).ranges.flatMap((slot) => gaps(slot, ranges));
			return { ...day, planned, busy, free, overlap, confirmed: shifts.length > 0 };
		});
		return { ...person, days };
	});
}
export type PersonCapacity = ReturnType<typeof teamCapacity>[number];
