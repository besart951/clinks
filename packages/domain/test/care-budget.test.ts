import { describe, expect, it } from 'vitest';
import { consumptionStage, priorityCategory, monthBudget } from '../src/spitex/care-budget.ts';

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

describe('thresholds per KLV category', () => {
	function use(recorded: number, ordered = 100) {
		return { recorded, ordered, remaining: ordered - recorded };
	}
	it.each([
		[0, null],
		[79, null],
		[80, 80],
		[89, 80],
		[90, 90],
		[99, 90],
		[100, 100],
		[101, 'over'],
	] as const)('classifies %i of 100 minutes once', (minutes, stage) => {
		expect(consumptionStage(use(minutes))).toBe(stage);
	});
	it('does not round up to the next threshold', () => {
		expect(consumptionStage(use(79999, 100000))).toBeNull();
		expect(consumptionStage(use(89999, 100000))).toBe(80);
		expect(consumptionStage(use(99999, 100000))).toBe(90);
		expect(consumptionStage(use(100001, 100000))).toBe('over');
	});
	it('keeps work without an order distinct from a category with zero allowance', () => {
		expect(consumptionStage(use(0, 0))).toBe('unallocated');
		expect(consumptionStage({ ...use(30, 0), remaining: null })).toBe('missing');
		expect(priorityCategory({ a: use(0), b: use(5), c: use(0, 0) })).toBeNull();
		expect(priorityCategory({ a: use(0), b: use(100), c: use(5, 0) })).toBe('c');
	});
	it('chooses one category on recalculation and never offsets B against A', () => {
		const values = { a: use(0, 400), b: use(101), c: use(95) };
		expect(priorityCategory(values)).toBe('b');
		expect(priorityCategory({ ...values, b: use(92) })).toBe('c');
		expect(priorityCategory({ ...values, b: use(95) })).toBe('b');
		expect(priorityCategory({ ...values, b: use(101), c: use(120) })).toBe('c');
		expect(priorityCategory({ ...values, b: use(75), c: use(15) })).toBeNull();
	});
});
