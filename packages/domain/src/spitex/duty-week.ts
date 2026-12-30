import { vacationPart, type VacationPeriod } from '../time/vacations.ts';
import type { CalendarDate } from '../shared/records.ts';
import { shiftDate, swissPublicHolidays, swissCantons } from '../shared/swiss-holidays.ts';
import { dailyTargetMinutes, weeklyTargetOn, type TargetSchedule } from '../time/work-time.ts';

/** Weekday 1 is Monday. A window is an explicit confirmation for this one local week. */
export type ShiftWindow = { weekday: number; startMinute: number; endMinute: number };
export type DutyDay = {
	date: CalendarDate;
	target: number | null;
	absence: 'none' | 'half' | 'full';
	blockedHalf?: 'am' | 'pm';
};
export type DutyWeek = { userId: string; revision: number; windows: ShiftWindow[]; days: DutyDay[] };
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

export interface DutyMember {
	userId: string;
	fallback: number | null;
}

type Employment = { userId: string | null; active: boolean; weeklyTargetMinutes: number | null };

/** A missing personnel file leaves the workload unknown. An inactive employee cannot be assigned. */
export function dutyMembers<Id extends string>(eligible: readonly Id[], employees: readonly Employment[]) {
	const employment = new Map(employees.map((entry) => [entry.userId, entry]));
	return eligible.flatMap((userId) => {
		const record = employment.get(userId);
		return record?.active === false ? [] : [{ userId, fallback: record?.weeklyTargetMinutes ?? null }];
	});
}

type ForMember<T> = T & { userId: string };
interface DutyInputs {
	windows: readonly Pick<DutyWeek, 'userId' | 'revision' | 'windows'>[];
	vacations: readonly ForMember<VacationPeriod>[];
	accounts: readonly ForMember<WeekInputs['accounts'][number]>[];
	days: readonly ForMember<WeekInputs['days'][number]>[];
	targets: readonly ForMember<TargetSchedule[number]>[];
}

/** All inputs belong to one tenant. Only approved leave and this week's window revisions enter the plan. */
export function projectDutyWeek(
	weekStart: CalendarDate,
	members: readonly DutyMember[],
	input: DutyInputs,
): DutyWeek[] {
	const windows = new Map(input.windows.map((w) => [w.userId, w]));
	const days = Map.groupBy(input.days, (row) => row.userId);
	const vacations = Map.groupBy(input.vacations, (row) => row.userId);
	const accounts = Map.groupBy(input.accounts, (row) => row.userId);
	const targets = Map.groupBy(input.targets, (row) => row.userId);
	return members.map(({ userId, fallback }) => {
		const stored = windows.get(userId);
		return {
			userId,
			revision: stored?.revision ?? 0,
			windows:
				stored?.windows.map(({ weekday, startMinute, endMinute }) => ({ weekday, startMinute, endMinute })) ?? [],
			days: dutyDays(weekStart, {
				fallback,
				days: days.get(userId) ?? [],
				vacations: vacations.get(userId) ?? [],
				accounts: accounts.get(userId) ?? [],
				targets: targets.get(userId) ?? [],
			}),
		};
	});
}
