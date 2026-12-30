import { it, expect } from 'vitest';
import { paginateRows, rowHeight } from '../src/table-layout.ts';

it('allows a header alone as the whole table but requires room for body text when rows follow', () => {
	const height = rowHeight(4);
	expect([...paginateRows([4], true, height, 12)]).toEqual([{ row: 0, start: 0, count: 4, nextPage: true }]);
	expect(() => [...paginateRows([4, 1], true, height, 12)]).toThrow('error.ws.contract_field_overflow');
});

it('starts a headerless row on the next page when it would split unnecessarily', () => {
	expect([...paginateRows([3, 8], false, 100, 30)]).toEqual([
		{ row: 0, start: 0, count: 3, nextPage: true },
		{ row: 1, start: 0, count: 3, nextPage: false },
		{ row: 1, start: 3, count: 5, nextPage: true },
	]);
});
