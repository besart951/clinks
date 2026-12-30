import { vacationDecisionError, vacationCancellation, vacationDayChanges } from '../src/time/vacation-decision.ts';
import { describe, it, expect } from 'vitest';
import { vacationGrant, vacationAccount } from '../src/time/work-time.ts';
import { vacationDates, vacationBusy, vacationConflict } from '../src/time/vacations.ts';
describe('vacation planner', () => {
	it('prorates inclusive employment days once and preserves unmodified accounts', () => {
		expect(vacationGrant(2026, 250, '2026-05-01')).toBe(170);
		expect(vacationGrant(2026, 250, '2026-05-18')).toBe(155);
		expect(vacationGrant(2028, 250, null, '2028-06-30')).toBe(125);
		expect(vacationGrant(2026, 247)).toBe(247);
		expect(vacationGrant(2026, 250, '2027-01-01')).toBe(0);
	});
	const period = { startsOn: '2026-12-24', endsOn: '2027-01-04', startsPm: true, endsAm: true };
	it('skips weekends and cantonal holidays, splits at New Year and uses half days', () => {
		const dates = vacationDates(period, [{ year: 2026, canton: 'SG' }]);
		expect(dates.map((d) => d.date)).toEqual([
			'2026-12-24',
			'2026-12-28',
			'2026-12-29',
			'2026-12-30',
			'2026-12-31',
			'2027-01-04',
		]);
		const days = dates.map((d) => ({ ...d, kind: 'vacation' as const }));
		expect(
			vacationAccount(
				days,
				{ vacationTenths: 250, carryoverVacationTenths: 10, employedFrom: '2026-05-18' },
				2026,
				'2026-12-28',
			),
		).toMatchObject({ taken: 0.5, planned: 4, left: 12 });
		expect(vacationAccount(days, undefined, 2027, '2026-12-28').planned).toBe(0.5);
		expect(vacationConflict(days, [], [{ weekStart: '2026-12-28' }], [])).toBe('error.ws.time.week_locked');
		expect(vacationConflict(days, [{ date: '2027-01-04', kind: 'sick' }], [], [])).toBe('error.ws.vacation.occupied');
	});
	it('publishes only the approved interval to booking', () => {
		expect(
			vacationBusy(['pending', 'approved', 'cancelled'].map((status) => ({ ...period, status, userId: 'x' }))),
		).toEqual([{ assigneeId: 'x', startsAt: '2026-12-24T11:00:00.000Z', endsAt: '2027-01-04T11:00:00.000Z' }]);
	});
});

describe('vacation decisions', () => {
	it('requires the current pending revision, and allows only the employee to withdraw', () => {
		const row = { revision: 3, status: 'pending', userId: 'employee' };
		const cmd = { action: 'withdraw' as const, revision: 3 };
		expect(vacationDecisionError(cmd, row, 'employee')).toBeNull();
		expect(vacationDecisionError(cmd, row, 'approver')).toBe('forbidden');
		expect(vacationDecisionError(cmd, null, 'employee')).toBe('conflict');
		expect(vacationDecisionError({ ...cmd, revision: 1 }, row, 'employee')).toBe('conflict');
		expect(vacationDecisionError(cmd, { ...row, status: 'approved' }, 'employee')).toBe('conflict');
		expect(vacationDecisionError({ ...cmd, action: 'cancel' }, { ...row, status: 'approved' }, 'approver')).toBeNull();
	});
	it('retains days with notes or expenses and cancels nothing in a submitted week', () => {
		const a = { date: '2027-05-07', note: '', extras: ['meal'] },
			b = { date: '2027-05-10', note: 'Course', extras: [] },
			c = { date: '2027-05-11', note: '', extras: [] };
		expect(vacationCancellation([a, b, c], [])).toEqual({ keep: [a, b], remove: [c] });
		expect(vacationCancellation([a, b, c], [{ weekStart: '2027-05-10' }])).toBeNull();
		expect(
			vacationDayChanges(
				[
					{ date: a.date, half: true },
					{ date: c.date, half: false },
				],
				[b, a],
			),
		).toEqual([
			{ date: a.date, half: true, existing: a },
			{ date: c.date, half: false, existing: undefined },
		]);
	});
});
