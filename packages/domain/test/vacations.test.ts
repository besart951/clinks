import { describe, it, expect } from 'vitest';
import { vacationGrant, vacationAccount } from '../src/work-time.ts';
import { vacationDates, vacationBusy, vacationConflict } from '../src/vacations.ts';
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
