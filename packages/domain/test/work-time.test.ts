import { describe, expect, it } from 'vitest';
import {
	blockMinutes,
	creditedMinutes,
	dailyTargetMinutes,
	dayBalance,
	dayTotals,
	requiredBreakMinutes,
	weekLocked,
	workDayKinds,
	workWeekDates,
} from '../src/work-time.ts';
import { weeklyMinutesOf, workloadPercent } from '../src/work-time.ts';
import { userPermissions } from '../src/permissions.ts';

const at = (time: string) => `2026-12-03T${time}:00.000Z`;
const block = (from: string, to: string | null, kind: 'work' | 'break' = 'work') => ({
	startsAt: at(from),
	endsAt: to && at(to),
	kind,
});

describe('working time', () => {
	it('counts blocks, a running one until now', () => {
		expect(blockMinutes(block('07:30', '12:10'), at('20:00'))).toBe(280);
		expect(blockMinutes(block('12:30', null), at('13:15'))).toBe(45);
		expect(
			dayTotals([block('07:30', '12:10'), block('12:10', '12:30', 'break'), block('12:30', null)], at('16:40')),
		).toEqual({
			work: 530,
			breaks: 20,
			running: 'work',
		});
	});

	it('asks for the breaks the labour law requires', () => {
		expect([5.5 * 60, 5.5 * 60 + 1, 7 * 60 + 1, 9 * 60 + 1].map(requiredBreakMinutes)).toEqual([0, 15, 30, 60]);
	});

	it('plans the weekly target over weekdays and credits paid absences', () => {
		expect(dailyTargetMinutes('2026-12-04', null)).toBe(504);
		expect(dailyTargetMinutes('2026-12-05', null)).toBe(0);
		expect(dailyTargetMinutes('2026-12-04', 2016)).toBe(403);
		const credits = Object.fromEntries(workDayKinds.map((kind) => [kind, creditedMinutes(kind, false, 504)]));
		expect(credits).toEqual({
			work: 0,
			vacation: 504,
			sick: 504,
			training: 504,
			compensation: 0,
			holiday: 504,
			off: 0,
		});
		expect(creditedMinutes('vacation', true, 504)).toBe(252);
	});

	it('balances a day against its plan and names a missing break', () => {
		const thursday = dayBalance(
			'2026-12-03',
			undefined,
			[block('07:30', '12:10'), block('12:10', '12:30', 'break'), block('12:30', '16:40')],
			null,
			at('20:00'),
		);
		expect(thursday).toEqual({ target: 504, worked: 530, credited: 0, balance: 26, missingBreak: 10 });
		expect(dayBalance('2026-12-03', { kind: 'vacation', half: false }, [], null, at('20:00')).balance).toBe(0);
		expect(dayBalance('2026-12-03', { kind: 'compensation', half: false }, [], null, at('20:00')).balance).toBe(-504);
		expect(dayBalance('2026-12-03', { kind: 'off', half: false }, [], null, at('20:00')).target).toBe(0);
	});

	it('knows the week and locks it once handed in', () => {
		expect(workWeekDates('2026-12-03')).toEqual([
			'2026-11-30',
			'2026-12-01',
			'2026-12-02',
			'2026-12-03',
			'2026-12-04',
			'2026-12-05',
			'2026-12-06',
		]);
		expect(weekLocked(undefined)).toBe(false);
		expect(weekLocked({ status: 'submitted' })).toBe(true);
	});

	it('lets every member record time but only approvers approve', () => {
		expect(userPermissions).toContain('time.track');
		expect(userPermissions).not.toContain('time.approve');
	});
});

describe('workload', () => {
	it('converts between percent of a full-time week and weekly minutes', () => {
		expect(workloadPercent(2520)).toBe(100);
		expect(workloadPercent(2016)).toBe(80);
		expect(weeklyMinutesOf(80)).toBe(2016);
		expect(weeklyMinutesOf(50)).toBe(1260);
		expect(workloadPercent(weeklyMinutesOf(60))).toBe(60);
	});
});
