import { expect, it } from 'vitest';
import { canChangePlan, personalPlanActions, planSelection, validPlanPeriod } from '../src/media/personal-plans.ts';

it('keeps revoked plans closed and requires a new end date for an extension', () => {
	const p = { revision: 7, revoked: false, through: '2027-06-04' };
	expect(canChangePlan(p, 7, '2027-06-05')).toBe(true);
	expect(canChangePlan(p, 7, p.through)).toBe(false);
	expect(canChangePlan(p, 6)).toBe(false);
	expect(canChangePlan({ ...p, revoked: true }, 7)).toBe(false);
	expect(Object.entries(personalPlanActions).filter(([, p]) => !p.requiresAddress)).toEqual([
		['revoke', { requiresAddress: false, notify: false }],
	]);
});
it('counts whole calendar days across daylight saving and allows an existing start only on extension', () => {
	const limits = { minDays: 2, maxDays: 4, today: '2027-03-28' };
	expect(validPlanPeriod('2027-03-28', '2027-03-29', limits, 'issue')).toBe(true);
	expect(validPlanPeriod('2027-03-27', '2027-03-30', limits, 'issue')).toBe(false);
	expect(validPlanPeriod('2027-03-27', '2027-03-30', limits, 'extend')).toBe(true);
	expect(validPlanPeriod('2027-03-27', '2027-03-31', limits, 'extend')).toBe(false);
	expect(validPlanPeriod('2027-03-26', '2027-03-27', limits, 'extend')).toBe(false);
});
it('resolves the original order, rejecting mismatched kinds and unavailable versions', () => {
	const a = { kind: 'video', id: 'a', title: 'A' } as const,
		b = { kind: 'playlist', id: 'b', title: 'B' } as const;
	expect(planSelection([b, a], [a, b])).toEqual([b, a]);
	expect(planSelection([a, b], [a])).toBeNull();
	expect(planSelection([{ id: a.id, kind: 'playlist' }], [a, b])).toBeNull();
});
