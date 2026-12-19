import { totalMinutes, type ClientMonth, type KlvCategory } from './care-services.ts';

export type MinuteBalance = { ordered: number; recorded: number; remaining: number | null };

/** A null balance means there was no applicable order at all. Zero is a real allowance. */
export function monthBudget(row: Pick<ClientMonth, 'ordered' | 'recorded' | 'uncoveredVisits' | 'visits'>) {
	const { ordered, recorded } = row;
	// The input already includes visit rounding. Never round again or offset one category against another.
	function balance(ordered: number, recorded: number): MinuteBalance {
		return { ordered, recorded, remaining: row.visits > row.uncoveredVisits ? ordered - recorded : null };
	}
	return {
		total: balance(totalMinutes(ordered), totalMinutes(recorded)),
		categories: {
			a: balance(ordered.a, recorded.a),
			b: balance(ordered.b, recorded.b),
			c: balance(ordered.c, recorded.c),
		} satisfies Record<KlvCategory, MinuteBalance>,
	};
}
