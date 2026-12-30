import type { CalendarDate, Timestamp } from '../shared/records.ts';
import { addDays, startOfWeek } from '../shared/dates.ts';
import {
	weeklyTargetOn,
	workAccountStart,
	dayBalance,
	type WorkBlock,
	type WorkDay,
	type TargetSchedule,
} from './work-schedule.ts';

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
