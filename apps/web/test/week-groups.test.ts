import { expect, it } from 'vitest';
import { weekGroups } from '../src/lib/features/calendar/week-groups.ts';

it('groups chained overlaps only in narrow lanes and separates adjacent visits', () => {
	const slots = [0, 15, 40, 70, 80].map((top) => ({ top, height: 30, lanes: 2 }));
	expect(weekGroups(slots, 112).map((g) => [g.items.length, g.end])).toEqual([
		[3, 70],
		[2, 110],
	]);
	for (const width of [0, 128, 350]) expect(weekGroups(slots, width)).toHaveLength(5);
	expect(weekGroups([], 100)).toEqual([]);
});
