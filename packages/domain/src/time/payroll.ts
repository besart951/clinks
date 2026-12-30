import type { CalendarDate, Timestamp } from '../shared/records.ts';
import type { UserId } from '../shared/ids.ts';
import { addDays, isoWeekday, startOfWeek } from '../shared/dates.ts';
import {
	dailyTargetMinutes,
	weeklyTargetOn,
	dayBalance,
	type WorkBlock,
	type WorkDay,
	type WorkWeek,
	type TargetSchedule,
} from './work-schedule.ts';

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
