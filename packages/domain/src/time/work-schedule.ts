import type { CalendarDate, TenantOwned, Timestamp } from '../shared/records.ts';
import type {
	TargetTimeId,
	UserId,
	VacationRequestId,
	WorkAccountId,
	WorkBlockId,
	WorkDayId,
	WorkWeekId,
} from '../shared/ids.ts';
import { addDays, isoWeekday, minutesBetween, startOfWeek } from '../shared/dates.ts';
import { swissPublicHolidays, type SwissCanton } from '../shared/swiss-holidays.ts';
import { unreachable } from '../shared/unreachable.ts';

/** Working time of staff (Zeiterfassung): stamped or entered blocks, the kind of a day, the handed-in week. */

export const workBlockKinds = ['work', 'break'] as const;
export type WorkBlockKind = (typeof workBlockKinds)[number];

export const workDayKinds = ['work', 'vacation', 'sick', 'training', 'compensation', 'holiday', 'off'] as const;
export type WorkDayKind = (typeof workDayKinds)[number];

export const workWeekStatuses = ['submitted', 'approved'] as const;
export type WorkWeekStatus = (typeof workWeekStatuses)[number];

export const workExtraKinds = ['expense', 'surcharge'] as const;
export type WorkExtraKind = (typeof workExtraKinds)[number];

export type StampLocation = { lat: number; lng: number; accuracyM?: number | null };

export type WorkBlock = TenantOwned<WorkBlockId> & {
	userId: UserId;
	date: CalendarDate;
	startsAt: Timestamp;
	/** Null while the clock runs. */
	endsAt: Timestamp | null;
	kind: WorkBlockKind;
	note: string;
	startLat?: number | null;
	startLng?: number | null;
	startAccuracyM?: number | null;
	endLat?: number | null;
	endLng?: number | null;
	endAccuracyM?: number | null;
};

export function formatStampCoordinates(lat: number, lng: number): string {
	return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

/** An expense (amount in Rappen) or a surcharge (amount in percent) recorded for a day. */
export type WorkExtra = { id: string; kind: WorkExtraKind; label: string; amount: number };

export type WorkDay = TenantOwned<WorkDayId> & {
	userId: UserId;
	date: CalendarDate;
	kind: WorkDayKind;
	vacationRequestId?: VacationRequestId;
	half: boolean;
	note: string;
	extras: WorkExtra[];
};

export type WorkWeek = TenantOwned<WorkWeekId> & {
	userId: UserId;
	/** The Monday of the week. */
	weekStart: CalendarDate;
	status: WorkWeekStatus;
	decidedBy: UserId | null;
	decidedAt: Timestamp | null;
};

/** A person's account for one year: vacation entitlement, what last year leaves over and the work canton. */
export type WorkAccount = TenantOwned<WorkAccountId> & {
	userId: UserId;
	year: number;
	/** Days in tenths: 25 days = 250. */
	vacationTenths: number;
	employedFrom?: CalendarDate | null;
	employedUntil?: CalendarDate | null;
	carryoverVacationTenths: number;
	carryoverMinutes: number;
	/** The first day the balance counts; null: the first recorded day of the year. */
	startsOn: CalendarDate | null;
	canton: SwissCanton | null;
};

/** What an account says when none was set: 25 days, nothing carried over, no canton. */
export const defaultVacationTenths = 250;

/**
 * A person's weekly target time (Sollzeit) from a day on: a new workload applies from its date, the days before keep
 * the one in force then. One entry per person and date.
 */
export type TargetTimeEntry = TenantOwned<TargetTimeId> & {
	userId: UserId;
	validFrom: CalendarDate;
	weeklyTargetMinutes: number;
};

/** A person's target times, in any order; what the planning and the accounts read for a day. */
export type TargetSchedule = readonly Pick<TargetTimeEntry, 'validFrom' | 'weeklyTargetMinutes'>[];

export const isWorkBlockKind = (value: string): value is WorkBlockKind =>
	(workBlockKinds as readonly string[]).includes(value);
export const isWorkDayKind = (value: string): value is WorkDayKind =>
	(workDayKinds as readonly string[]).includes(value);

/** A full-time week in Switzerland when the employment does not say otherwise: 42 hours. */
export const defaultWeeklyTargetMinutes = 42 * 60;

/** The workload in percent of a full-time week (rounded), e.g. 80 for 33 h 36 min. */
export function workloadPercent(weeklyMinutes: number): number {
	return Math.round((weeklyMinutes / defaultWeeklyTargetMinutes) * 100);
}

/** The weekly minutes of a workload in percent of a full-time week, e.g. 2016 for 80 %. */
export function weeklyMinutesOf(percent: number): number {
	return Math.round((defaultWeeklyTargetMinutes * percent) / 100);
}

/** Minutes a block lasts; a running block lasts until `now`. */
export function blockMinutes(block: Pick<WorkBlock, 'startsAt' | 'endsAt'>, now: Timestamp): number {
	return Math.max(0, Math.floor(minutesBetween(block.startsAt, block.endsAt ?? now)));
}

export type DayTotals = { work: number; breaks: number; running: WorkBlockKind | null };

export function dayTotals(
	blocks: readonly Pick<WorkBlock, 'startsAt' | 'endsAt' | 'kind'>[],
	now: Timestamp,
): DayTotals {
	let work = 0,
		breaks = 0,
		running: WorkBlockKind | null = null;
	for (const block of blocks) {
		const minutes = blockMinutes(block, now);
		if (block.kind === 'work') work += minutes;
		else breaks += minutes;
		if (block.endsAt === null) running = block.kind;
	}
	return { work, breaks, running };
}

/** Minimum break by working time (ArG Art. 15): 15 min over 5½ h, 30 min over 7 h, 60 min over 9 h. */
export function requiredBreakMinutes(workMinutes: number): number {
	if (workMinutes > 9 * 60) return 60;
	if (workMinutes > 7 * 60) return 30;
	if (workMinutes > 5.5 * 60) return 15;
	return 0;
}

/**
 * The weekly target in force on a date: the latest entry from that date on. Before the first entry the first one
 * applies (nothing older is known); without any entry, full time.
 */
export function weeklyTargetOn(schedule: TargetSchedule, date: CalendarDate): number {
	let current: TargetSchedule[number] | undefined;
	let first: TargetSchedule[number] | undefined;
	for (const entry of schedule) {
		if (!first || entry.validFrom < first.validFrom) first = entry;
		if (entry.validFrom <= date && (!current || entry.validFrom > current.validFrom)) current = entry;
	}
	return (current ?? first)?.weeklyTargetMinutes ?? defaultWeeklyTargetMinutes;
}

/** The planned time of a day: the weekly target spread over Monday to Friday. */
export function dailyTargetMinutes(date: CalendarDate, weeklyTargetMinutes: number | null): number {
	if (isoWeekday(date) > 5) return 0;
	return Math.round((weeklyTargetMinutes ?? defaultWeeklyTargetMinutes) / 5);
}

function absenceMinutes(half: boolean, target: number) {
	return half ? Math.round(target / 2) : target;
}

/** Time a day kind counts as worked: absences that are paid count as the planned time (half for half days). */
export function creditedMinutes(kind: WorkDayKind, half: boolean, target: number): number {
	switch (kind) {
		case 'vacation':
		case 'sick':
		case 'training':
		case 'holiday':
			return absenceMinutes(half, target);
		case 'work':
		case 'compensation':
		case 'off':
			return 0;
		default:
			return unreachable(kind);
	}
}

export type DayBalance = { target: number; worked: number; credited: number; balance: number; missingBreak: number };

/** Planned against worked time for one day; compensation days draw the balance down, free days plan nothing. */
export function dayBalance(
	date: CalendarDate,
	day: Pick<WorkDay, 'kind' | 'half'> | undefined,
	blocks: readonly Pick<WorkBlock, 'startsAt' | 'endsAt' | 'kind'>[],
	weeklyTargetMinutes: number | null,
	now: Timestamp,
	publicHoliday = false,
): DayBalance {
	// A public holiday counts as a paid absence unless the day says otherwise; work on it is overtime.
	const kind = day?.kind ?? (publicHoliday ? 'holiday' : 'work');
	const target = kind === 'off' ? 0 : dailyTargetMinutes(date, weeklyTargetMinutes);
	const { work, breaks } = dayTotals(blocks, now);
	const credited = creditedMinutes(kind, day?.half ?? false, target);
	return {
		target,
		worked: work,
		credited,
		balance: work + credited - target,
		missingBreak: Math.max(0, requiredBreakMinutes(work) - breaks),
	};
}

/** The seven dates of the week a date falls in, Monday first. */
export function workWeekDates(date: CalendarDate): CalendarDate[] {
	const monday = startOfWeek(date);
	return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** A handed-in or approved week is closed: its blocks and days change only after it is handed back. */
export function weekLocked(week: Pick<WorkWeek, 'status'> | undefined): boolean {
	return week !== undefined;
}

/** The canton's public holidays of a year by date; none without a canton. */
export function publicHolidays(canton: SwissCanton | null, year: number): Map<CalendarDate, string> {
	if (!canton) return new Map();
	return new Map(swissPublicHolidays(canton, year).map((holiday) => [holiday.date as CalendarDate, holiday.label]));
}

/** Explicit start, otherwise the first time or day entry in this account year. */
export function workAccountStart(
	year: number,
	startsOn: CalendarDate | null,
	entries: readonly { date: CalendarDate }[],
): CalendarDate | null {
	if (startsOn) return startsOn;
	let first: CalendarDate | null = null;
	for (const { date } of entries) {
		if (date.startsWith(year + '-') && (!first || date < first)) first = date;
	}
	return first;
}

export type TimeGap =
	{ date: CalendarDate; kind: 'missing'; minutes: number } | { date: CalendarDate; kind: 'work' | 'break' };

/** One person's past working days in the selected week. A running clock needs review even after another block. */
export function missingWorkDays(input: {
	week: CalendarDate;
	today: CalendarDate;
	targets: TargetSchedule;
	blocks: readonly Pick<WorkBlock, 'date' | 'kind' | 'endsAt'>[];
	days: readonly Pick<WorkDay, 'date' | 'kind' | 'half'>[];
	startOf: (year: number) => CalendarDate | null;
	holiday: (date: CalendarDate) => boolean;
}): TimeGap[] {
	const gaps: TimeGap[] = [];
	const starts = new Map<number, CalendarDate | null>();
	for (const date of workWeekDates(input.week)) {
		if (date >= input.today) break;
		const year = Number(date.slice(0, 4));
		if (!starts.has(year)) starts.set(year, input.startOf(year));
		const startsOn = starts.get(year);
		if (!startsOn || date < startsOn) continue;
		const blocks = input.blocks.filter((block) => block.date === date);
		const running = blocks.find((block) => block.endsAt === null);
		if (running) {
			gaps.push({ date, kind: running.kind });
			continue;
		}
		if (blocks.some((block) => block.kind === 'work')) continue;
		const day = input.days.find((day) => day.date === date);
		const kind = day?.kind ?? (input.holiday(date) ? 'holiday' : 'work');
		if (kind === 'off') continue;
		const target = dailyTargetMinutes(date, weeklyTargetOn(input.targets, date));
		// A day off in lieu consumes the balance but does not need a work entry for its absent part.
		const half = day?.half ?? false;
		const covered = kind === 'compensation' ? absenceMinutes(half, target) : creditedMinutes(kind, half, target);
		if (target > covered) gaps.push({ date, kind: 'missing', minutes: target - covered });
	}
	return gaps;
}
