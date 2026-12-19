import { klvCategories, totalMinutes, type ClientMonth, type KlvCategory } from './care-services.ts';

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

/** Decide on whole minutes. A rounded percentage must never raise an alert early. */
export function consumptionStage({ ordered, recorded, remaining }: MinuteBalance) {
	if (remaining === null) return 'missing';
	if (!ordered) return 'unallocated';
	if (recorded > ordered) return 'over';
	if (recorded === ordered) return 100;
	if (recorded * 10 >= ordered * 9) return 90;
	if (recorded * 10 >= ordered * 8) return 80;
	return null;
}

/** The biggest overrun in minutes (including work without a target), then the highest
 * fraction used. Equal values stay in A/B/C order. An unused category needs no alert. */
export function priorityCategory(values: Record<KlvCategory, MinuteBalance>): KlvCategory | null {
	let best: KlvCategory | null = null;
	for (const key of klvCategories) {
		const value = values[key];
		const stage = consumptionStage(value);
		if (stage === null || stage === 'missing' || !value.recorded) continue;
		const previous: MinuteBalance | null = best ? values[best] : null;
		if (!previous || moreUrgent(value, previous)) best = key;
	}
	return best;
}

function moreUrgent(a: MinuteBalance, b: MinuteBalance) {
	const extraA = a.recorded - a.ordered;
	const extraB = b.recorded - b.ordered;
	if (extraA > 0 || extraB > 0) return extraA > extraB;
	return a.recorded * b.ordered > b.recorded * a.ordered;
}
