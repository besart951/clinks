import { describe, expect, it } from 'vitest';
import {
	missingWorkDays,
	workAccountStart,
	weeklyTargetOn,
	dayBalance,
	monthPayroll,
	monthTargetMinutes,
	publicHolidays,
	vacationAccount,
	yearLedger,
	type WorkDay,
} from '../src/time/work-time.ts';

const day = (date: string, kind: WorkDay['kind'], half = false) => ({ date, kind, half });
const work = (date: string, from: string, to: string) => ({
	date,
	startsAt: `${date}T${from}:00.000Z`,
	endsAt: `${date}T${to}:00.000Z`,
	kind: 'work' as const,
});

describe('time accounts', () => {
	const zh = publicHolidays('ZH', 2026);

	it('finds past gaps only from entry, accounting for workload changes, holidays and partial absences', () => {
		const week = '2026-12-21';
		const input = {
			week,
			today: '2026-12-28',
			targets: [
				{ validFrom: week, weeklyTargetMinutes: 2520 },
				{ validFrom: '2026-12-23', weeklyTargetMinutes: 2016 },
			],
			blocks: [],
			days: [day('2026-12-23', 'vacation', true), day('2026-12-24', 'sick')],
			holiday: (date: string) => zh.has(date),
			startOf: () => '2026-12-22',
		};
		expect(missingWorkDays(input)).toEqual([
			{ date: '2026-12-22', kind: 'missing', minutes: 504 },
			{ date: '2026-12-23', kind: 'missing', minutes: 201 },
		]);
		expect(missingWorkDays({ ...input, today: '2026-12-22' })).toEqual([]);
		expect(missingWorkDays({ ...input, startOf: () => null })).toEqual([]);
	});

	it('separates running clocks and breaks from missing work across account years', () => {
		const dates = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'];
		const blocks = [
			{ ...work(dates[0], '10:00', '10:30'), kind: 'break' as const },
			work(dates[1], '09:00', '09:30'),
			{ ...work(dates[2], '09:00', '09:30'), endsAt: null },
			{ ...work(dates[3], '11:00', '12:00'), kind: 'break' as const, endsAt: null },
		];
		expect(
			missingWorkDays({
				week: dates[0],
				today: '2027-01-04',
				targets: [],
				blocks,
				days: [],
				holiday: () => false,
				startOf: (year) => workAccountStart(year, null, blocks),
			}),
		).toEqual([
			{ kind: 'missing', date: dates[0], minutes: 504 },
			{ kind: 'work', date: dates[2] },
			{ kind: 'break', date: dates[3] },
		]);
		expect(workAccountStart(2026, '2026-12-31', blocks)).toBe('2026-12-31');
	});

	it('does not demand a work block for a full day off or compensation', () => {
		const week = '2026-11-16';
		const days = [
			day(week, 'off'),
			day('2026-11-17', 'compensation'),
			day('2026-11-18', 'compensation', true),
			day('2026-11-19', 'training'),
		];
		expect(
			missingWorkDays({
				week,
				today: '2026-11-20',
				days,
				targets: [],
				blocks: [],
				startOf: () => week,
				holiday: () => false,
			}),
		).toEqual([{ date: '2026-11-18', kind: 'missing', minutes: 252 }]);
	});

	it('knows the canton holidays and none without a canton', () => {
		expect(zh.has('2026-12-25')).toBe(true);
		expect(zh.has('2026-08-01')).toBe(true);
		expect(publicHolidays(null, 2026).size).toBe(0);
	});

	it('counts a weekday holiday as paid and work on it as overtime', () => {
		const now = '2026-12-26T00:00:00.000Z';
		expect(dayBalance('2026-12-25', undefined, [], null, now, true)).toMatchObject({ target: 504, balance: 0 });
		expect(dayBalance('2026-12-25', undefined, [work('2026-12-25', '08:00', '10:00')], null, now, true).balance).toBe(
			120,
		);
		// An explicit day kind wins over the holiday.
		expect(dayBalance('2026-12-25', day('2026-12-25', 'work'), [], null, now, true).balance).toBe(-504);
	});

	it('leaves the month target without the weekday holidays', () => {
		// December 2026: 23 weekdays, Christmas on a Friday; Stephanstag is a Saturday.
		expect(monthTargetMinutes(2026, 12, zh, [])).toBe(22 * 504);
		expect(monthTargetMinutes(2026, 12, new Map(), [])).toBe(23 * 504);
	});

	it('counts a new workload from its date: full time to the 15th, 80 % after', () => {
		const targets = [
			{ validFrom: '2026-01-01', weeklyTargetMinutes: 2520 },
			{ validFrom: '2026-12-16', weeklyTargetMinutes: 2016 },
		] as const;
		// December 2026 without holidays: 11 weekdays up to Tuesday the 15th, 12 from Wednesday the 16th.
		expect(monthTargetMinutes(2026, 12, new Map(), targets)).toBe(11 * 504 + 12 * 403);
		// November knows nothing of the change.
		expect(monthTargetMinutes(2026, 11, new Map(), targets)).toBe(21 * 504);
	});

	it('reads the target in force on a day', () => {
		const targets = [
			{ validFrom: '2026-12-16', weeklyTargetMinutes: 2016 },
			{ validFrom: '2026-03-01', weeklyTargetMinutes: 2268 },
		];
		expect(weeklyTargetOn(targets, '2026-12-15')).toBe(2268);
		expect(weeklyTargetOn(targets, '2026-12-16')).toBe(2016);
		// Before the first entry: the first one; nothing set: full time.
		expect(weeklyTargetOn(targets, '2026-01-05')).toBe(2268);
		expect(weeklyTargetOn([], '2026-01-05')).toBe(2520);
	});

	it('adds up the year from the carry-over to today', () => {
		const ledger = yearLedger({
			year: 2026,
			today: '2026-01-06',
			now: '2026-01-06T00:00:00.000Z',
			blocks: [work('2026-01-05', '07:00', '16:24'), work('2026-01-06', '07:00', '15:00')],
			days: [day('2026-01-02', 'compensation')],
			holidays: zh,
			targets: [],
			carryoverMinutes: 600,
			startsOn: null,
		});
		// 1.1. Neujahr 0; 2.1. Berchtoldstag, but marked compensation: −504; 5.1. +60; 6.1. −24.
		expect(ledger.months[0].balance).toBe(-504 + 60 - 24);
		expect(ledger.balance).toBe(600 - 504 + 60 - 24);
		expect(ledger.compensated).toBe(504);
		expect(ledger.weeks[0].weekStart).toBe('2026-01-05');
	});

	it('starts at the account start, else at the first recorded day', () => {
		const input = {
			year: 2026,
			today: '2026-03-04',
			now: '2026-03-04T00:00:00.000Z',
			blocks: [work('2026-03-03', '07:00', '15:24')],
			days: [],
			holidays: new Map(),
			targets: [],
			carryoverMinutes: 0,
		};
		// From 3.3. only: one full day; today (4.3.) has nothing yet and does not count.
		expect(yearLedger({ ...input, startsOn: null }).balance).toBe(0);
		expect(yearLedger({ ...input, startsOn: '2026-03-02' }).balance).toBe(-504);
	});

	it('counts vacation on weekdays, halves as half, past as taken and future as planned', () => {
		const days = [
			day('2026-03-02', 'vacation'),
			day('2026-03-03', 'vacation', true),
			day('2026-03-07', 'vacation'),
			day('2026-12-28', 'vacation'),
			day('2025-12-30', 'vacation'),
		];
		expect(vacationAccount(days, { vacationTenths: 250, carryoverVacationTenths: 20 }, 2026, '2026-12-04')).toEqual({
			entitlement: 25,
			carryover: 2,
			taken: 1.5,
			planned: 1,
			left: 24.5,
		});
		expect(vacationAccount([], undefined, 2026, '2026-12-04').left).toBe(25);
	});
});

describe('payroll month', () => {
	it('counts approved weeks only and names who is missing', () => {
		const a = 'a' as never,
			b = 'b' as never;
		const input = (): Parameters<typeof monthPayroll>[0] => ({
			year: 2026,
			month: 11,
			today: '2026-11-30',
			now: '2026-12-01T00:00:00.000Z',
			userIds: [a, b],
			blocks: [
				{ ...work('2026-11-02', '07:00', '16:24'), userId: a },
				{ ...work('2026-11-07', '09:00', '11:00'), userId: a },
			],
			days: [
				{ userId: a, date: '2026-11-03', kind: 'sick', half: false, extras: [] },
				{ userId: a, date: '2026-11-04', kind: 'vacation', half: true, extras: [] },
				{
					userId: a,
					date: '2026-11-05',
					kind: 'work',
					half: false,
					extras: [{ id: 'p', kind: 'expense', label: 'Parking', amount: 650 }],
				},
			],
			weeks: [{ userId: a, weekStart: '2026-11-02', status: 'approved' }],
			holidaysOf: () => new Map(),
			targetsOf: () => [],
		});
		const result = monthPayroll(input());
		const row = result.rows[0];
		expect(row).toMatchObject({ sickDays: 1, vacationDays: 0.5, weekendMinutes: 120, expenses: 650 });
		// Mon 564 worked, Tue sick 504, Wed half vacation 252, Sat 120.
		expect(row.minutes).toBe(564 + 504 + 252 + 120);
		expect(result.missing).toEqual([a, b]);
		const later = monthPayroll({ ...input(), startOf: (id) => (id === b ? '2026-12-01' : null) });
		expect(later.missing).toEqual([a]);
	});
});
