import type { CalendarDate, TenantOwned, Timestamp } from './records.ts';
import type {
	TargetTimeId,
	UserId,
	VacationRequestId,
	WorkAccountId,
	WorkBlockId,
	WorkDayId,
	WorkWeekId,
} from './ids.ts';
import { addDays, isoWeekday, minutesBetween, startOfWeek } from './dates.ts';
import { swissPublicHolidays, type SwissCanton } from './swiss-holidays.ts';
import { unreachable } from './unreachable.ts';

/** Working time of staff (Zeiterfassung): stamped or entered blocks, the kind of a day, the handed-in week. */

export const workBlockKinds = ['work', 'break'] as const;
export type WorkBlockKind = (typeof workBlockKinds)[number];

export const workDayKinds = ['work', 'vacation', 'sick', 'training', 'compensation', 'holiday', 'off'] as const;
export type WorkDayKind = (typeof workDayKinds)[number];

export const workWeekStatuses = ['submitted', 'approved'] as const;
export type WorkWeekStatus = (typeof workWeekStatuses)[number];

export const workExtraKinds = ['expense', 'surcharge'] as const;
export type WorkExtraKind = (typeof workExtraKinds)[number];

export type WorkBlock = TenantOwned<WorkBlockId> & {
	userId: UserId;
	date: CalendarDate;
	startsAt: Timestamp;
	/** Null while the clock runs. */
	endsAt: Timestamp | null;
	kind: WorkBlockKind;
	note: string;
};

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

export type LedgerWeek = { weekStart: CalendarDate; worked: number; target: number; balance: number };
export type LedgerMonth = { month: number; balance: number };
export type YearLedger = {
	weeks: LedgerWeek[];
	months: LedgerMonth[];
	/** Carry-over plus every day from 1 January to `today`. */
	balance: number;
	/** Compensation days taken this year, in minutes. */
	compensated: number;
};

/**
 * What one person's year adds up to: balance per week and month from the account's start (else the first recorded
 * day, never before 1 January) to today, plus the carry-over.
 */
export function yearLedger(input: {
	year: number;
	today: CalendarDate;
	now: Timestamp;
	blocks: readonly Pick<WorkBlock, 'date' | 'startsAt' | 'endsAt' | 'kind'>[];
	days: readonly Pick<WorkDay, 'date' | 'kind' | 'half'>[];
	holidays: ReadonlyMap<CalendarDate, string>;
	targets: TargetSchedule;
	carryoverMinutes: number;
	startsOn: CalendarDate | null;
}): YearLedger {
	const blocksByDate = new Map<CalendarDate, (typeof input.blocks)[number][]>();
	for (const block of input.blocks) blocksByDate.set(block.date, [...(blocksByDate.get(block.date) ?? []), block]);
	const dayByDate = new Map(input.days.map((day) => [day.date, day]));
	const weeks = new Map<CalendarDate, LedgerWeek>();
	const months = Array.from({ length: 12 }, (_, i): LedgerMonth => ({ month: i + 1, balance: 0 }));
	let balance = input.carryoverMinutes,
		compensated = 0;
	const january = `${input.year}-01-01` as CalendarDate;
	const start = workAccountStart(input.year, input.startsOn, [...input.blocks, ...input.days]) ?? input.today;
	const first = start > january ? start : january;
	const last = (input.today < `${input.year}-12-31` ? input.today : `${input.year}-12-31`) as CalendarDate;
	for (let date = first; date <= last; date = addDays(date, 1)) {
		const day = dayByDate.get(date);
		// Today counts once something is recorded; until then the day is still ahead.
		if (date === input.today && !day && !blocksByDate.has(date)) continue;
		const result = dayBalance(
			date,
			day,
			blocksByDate.get(date) ?? [],
			weeklyTargetOn(input.targets, date),
			input.now,
			input.holidays.has(date),
		);
		if (day?.kind === 'compensation') compensated += result.target;
		balance += result.balance;
		months[Number(date.slice(5, 7)) - 1].balance += result.balance;
		const monday = startOfWeek(date);
		const week = weeks.get(monday) ?? { weekStart: monday, worked: 0, target: 0, balance: 0 };
		week.worked += result.worked + result.credited;
		week.target += result.target;
		week.balance += result.balance;
		weeks.set(monday, week);
	}
	return { weeks: [...weeks.values()].reverse(), months, balance, compensated };
}

/** Only an explicitly shortened employment year is prorated. Existing annual grants keep their precision. */
export function vacationGrant(
	year: number,
	annualTenths: number,
	from?: CalendarDate | null,
	until?: CalendarDate | null,
) {
	const jan = Date.UTC(year, 0, 1),
		next = Date.UTC(year + 1, 0, 1);
	const first = from ? Math.max(jan, Date.parse(from)) : jan;
	const end = until ? Math.min(next, Date.parse(until) + 86400000) : next;
	if (first === jan && end === next) return annualTenths;
	return 5 * Math.round((annualTenths * Math.max(0, end - first)) / (5 * (next - jan)));
}

export type VacationAccount = { entitlement: number; carryover: number; taken: number; planned: number; left: number };

/**
 * Vacation in days: what was taken before today and what is planned from today, counting weekdays only and half
 * days as 0.5; what is left is entitlement plus carry-over minus both.
 */
export function vacationAccount(
	days: readonly Pick<WorkDay, 'date' | 'kind' | 'half'>[],
	account:
		Pick<WorkAccount, 'vacationTenths' | 'carryoverVacationTenths' | 'employedFrom' | 'employedUntil'> | undefined,
	year: number,
	today: CalendarDate,
): VacationAccount {
	let taken = 0,
		planned = 0;
	for (const day of days) {
		if (day.kind !== 'vacation' || !day.date.startsWith(`${year}-`) || isoWeekday(day.date) > 5) continue;
		const amount = day.half ? 5 : 10;
		if (day.date < today) taken += amount;
		else planned += amount;
	}
	const entitlement = vacationGrant(
		year,
		account?.vacationTenths ?? defaultVacationTenths,
		account?.employedFrom,
		account?.employedUntil,
	);
	const carryover = account?.carryoverVacationTenths ?? 0;
	return {
		entitlement: entitlement / 10,
		carryover: carryover / 10,
		taken: taken / 10,
		planned: planned / 10,
		left: (entitlement + carryover - taken - planned) / 10,
	};
}

/**
 * The planned minutes of a month: weekdays without public holidays, each with the weekly target in force that day,
 * so a new workload from the middle of the month counts from its date.
 */
export function monthTargetMinutes(
	year: number,
	month: number,
	holidays: ReadonlyMap<CalendarDate, string>,
	targets: TargetSchedule,
): number {
	let total = 0;
	const first = `${year}-${String(month).padStart(2, '0')}-01` as CalendarDate;
	for (let date = first; date.slice(5, 7) === first.slice(5, 7); date = addDays(date, 1))
		if (!holidays.has(date)) total += dailyTargetMinutes(date, weeklyTargetOn(targets, date));
	return total;
}

export type PayrollRow = {
	userId: UserId;
	/** Worked plus paid absences, in minutes. */
	minutes: number;
	balance: number;
	sickDays: number;
	vacationDays: number;
	trainingDays: number;
	/** Work on Saturdays and Sundays, in minutes. */
	weekendMinutes: number;
	/** Expenses in Rappen. */
	expenses: number;
};

/**
 * One month for payroll, per person: only the days of approved weeks count. `missing` names the people with
 * weekdays of the month (up to `today`) in weeks that are not approved yet.
 */
export function monthPayroll(input: {
	year: number;
	month: number;
	today: CalendarDate;
	now: Timestamp;
	userIds: readonly UserId[];
	blocks: readonly Pick<WorkBlock, 'userId' | 'date' | 'startsAt' | 'endsAt' | 'kind'>[];
	days: readonly Pick<WorkDay, 'userId' | 'date' | 'kind' | 'half' | 'extras'>[];
	weeks: readonly Pick<WorkWeek, 'userId' | 'weekStart' | 'status'>[];
	holidaysOf: (userId: UserId) => ReadonlyMap<CalendarDate, string>;
	targetsOf: (userId: UserId) => TargetSchedule;
	/** The first day a person's time counts; earlier days are no gap. */
	startOf?: (userId: UserId) => CalendarDate | null;
}): { rows: PayrollRow[]; missing: UserId[] } {
	const prefix = `${input.year}-${String(input.month).padStart(2, '0')}-`;
	const approved = new Set(input.weeks.filter((w) => w.status === 'approved').map((w) => `${w.userId}:${w.weekStart}`));
	const rows: PayrollRow[] = [];
	const missing: UserId[] = [];
	for (const userId of input.userIds) {
		const row: PayrollRow = {
			userId,
			minutes: 0,
			balance: 0,
			sickDays: 0,
			vacationDays: 0,
			trainingDays: 0,
			weekendMinutes: 0,
			expenses: 0,
		};
		let gap = false;
		const holidays = input.holidaysOf(userId);
		const targets = input.targetsOf(userId);
		const start = input.startOf?.(userId) ?? null;
		for (let date = `${prefix}01` as CalendarDate; date.startsWith(prefix); date = addDays(date, 1)) {
			if (!approved.has(`${userId}:${startOfWeek(date)}`)) {
				if (date <= input.today && isoWeekday(date) <= 5 && (!start || date >= start)) gap = true;
				continue;
			}
			const day = input.days.find((d) => d.userId === userId && d.date === date);
			const blocks = input.blocks.filter((b) => b.userId === userId && b.date === date);
			const result = dayBalance(date, day, blocks, weeklyTargetOn(targets, date), input.now, holidays.has(date));
			row.minutes += result.worked + result.credited;
			row.balance += result.balance;
			if (isoWeekday(date) > 5) row.weekendMinutes += result.worked;
			const share = result.target > 0 ? (day?.half ? 0.5 : 1) : 0;
			if (day?.kind === 'sick') row.sickDays += share;
			if (day?.kind === 'vacation') row.vacationDays += share;
			if (day?.kind === 'training') row.trainingDays += share;
			for (const extra of day?.extras ?? []) if (extra.kind === 'expense') row.expenses += extra.amount;
		}
		rows.push(row);
		if (gap) missing.push(userId);
	}
	return { rows, missing };
}
