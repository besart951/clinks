import { describe, expect, it } from 'vitest';
import { monthBudget } from '../src/care-budget.ts';

const month = { ordered: { a: 120, b: 120, c: 0 }, recorded: { a: 0, b: 90, c: 0 }, visits: 2, uncoveredVisits: 0 };
describe('monthly minutes after visit rounding', () => {
	it.each([
		[90, 30],
		[120, 0],
		[135, -15],
	])('keeps %i recorded minutes signed against 120', (minutes, expected) => {
		const budget = monthBudget({ ...month, recorded: { ...month.recorded, b: minutes } });
		expect(budget.categories.b).toEqual({ ordered: 120, recorded: minutes, remaining: expected });
		expect(budget.total.remaining).toBe(120 + expected);
	});
	it('distinguishes an uncovered client from a category with no allowance', () => {
		const recorded = { ...month.recorded, c: 15 };
		const gap = monthBudget({ ...month, recorded, uncoveredVisits: 1 });
		expect(gap.categories.c).toEqual({ ordered: 0, recorded: 15, remaining: -15 });
		expect(gap.total.remaining).toBe(135);
		const missing = monthBudget({ ...month, ordered: { a: 0, b: 0, c: 0 }, recorded, uncoveredVisits: 2 });
		expect(missing.categories.c.remaining).toBeNull();
		expect(missing.total).toEqual({ ordered: 0, recorded: 105, remaining: null });
	});
});
