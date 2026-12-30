import { expect, it } from 'vitest';
import { boardRows, keyboardTarget, movableCard } from '../src/lib/components/common/board/board-layout.ts';

const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ id }));
const left = { key: 'todo', label: 'A', rows: [a, b, c] };
const right = { key: 'done', label: 'B', rows: [c] };
const columns = [left, right];

it('locates the slot by counting only the remaining cards', () => {
	const visible = (index: number) =>
		boardRows(left, b.id, { status: 'todo', index, height: 89 })
			.filter((item) => item.key !== b.id)
			.map((item) => item.key);
	expect(visible(0)).toEqual(['drop-slot', 'a', 'c']);
	expect(visible(1)).toEqual(['a', 'drop-slot', 'c']);
	expect(visible(2)).toEqual(['a', 'c', 'drop-slot']);
	expect(boardRows(right, b.id, { status: 'todo', index: 0, height: 89 })).toEqual([
		{ kind: 'card', row: c, key: c.id },
	]);
	expect(left.rows).toEqual([a, b, c]);
});

it('clamps horizontal keys, respects time sorting and stops at the bounds', () => {
	const from = { status: 'todo', index: 2 };
	expect(keyboardTarget(columns, from, 'ArrowRight', true)).toEqual({ status: 'done', index: 1 });
	expect(keyboardTarget(columns, from, 'ArrowRight', false)).toEqual({ status: 'done', index: 0 });
	expect(keyboardTarget(columns, from, 'ArrowUp', true)).toEqual({ status: 'todo', index: 1 });
	expect(keyboardTarget(columns, from, 'ArrowUp', false)).toBeNull();
	for (const key of ['ArrowDown', 'ArrowLeft', 'Enter']) expect(keyboardTarget(columns, from, key, true)).toBeNull();
});

it('uses the current card and rejects missing, unchanged and out-of-range moves', () => {
	const to = { status: 'done', index: 1 };
	expect(movableCard(columns, 'b', 'todo', to, true)).toBe(b);
	expect(movableCard([right], 'b', 'todo', to, true)).toBeNull();
	expect(movableCard([left], 'b', 'todo', to, true)).toBeNull();
	expect(movableCard(columns, 'a', 'todo', { ...to, index: 2 }, true)).toBeNull();
	expect(movableCard(columns, 'a', 'todo', { status: 'todo', index: 0 }, true)).toBeNull();
	expect(movableCard(columns, 'b', 'todo', { status: 'todo', index: 0 }, false)).toBeNull();
});
