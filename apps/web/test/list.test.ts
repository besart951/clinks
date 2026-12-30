import { describe, expect, it, vi } from 'vitest';
import { listPress, rangeBetween, type PressInput } from '../src/lib/features/list/list-press';
import { swipeSide } from '../src/lib/features/list/row-gesture.svelte';
import { ListModel, type ListAction, type ListOptions } from '../src/lib/features/list/list-model.svelte';

const click: PressInput = { detail: 1, ctrl: false, shift: false, touch: false, picking: false, openOn: 'double' };

describe('listPress', () => {
	it('marks on a click where a double click opens, and opens where a click does', () => {
		expect(listPress(click)).toBe('mark');
		expect(listPress({ ...click, detail: 2 })).toBe('open');
		expect(listPress({ ...click, detail: 0 })).toBe('open');
		expect(listPress({ ...click, openOn: 'click' })).toBe('open');
	});

	it('adds with Ctrl and picks a range with Shift', () => {
		expect(listPress({ ...click, ctrl: true, openOn: 'click' })).toBe('toggle');
		expect(listPress({ ...click, shift: true })).toBe('range');
	});

	it('opens on a tap, and adds once a long press started picking', () => {
		expect(listPress({ ...click, touch: true })).toBe('open');
		expect(listPress({ ...click, touch: true, picking: true })).toBe('toggle');
	});
});

describe('rangeBetween', () => {
	it('takes both ends in list order, either direction', () => {
		expect(rangeBetween(['a', 'b', 'c', 'd'], 'c', 'a')).toEqual(['a', 'b', 'c']);
		expect(rangeBetween(['a', 'b', 'c'], null, 'b')).toEqual(['b']);
	});
});

describe('swipeSide', () => {
	it('needs a third of the row', () => {
		expect(swipeSide(50, 300)).toBeNull();
		expect(swipeSide(100, 300)).toBe('start');
		expect(swipeSide(-120, 300)).toBe('end');
	});
});

describe('ListModel', () => {
	type Row = { id: string; locked: boolean };
	const rows: Row[] = [
		{ id: 'a', locked: false },
		{ id: 'b', locked: true },
		{ id: 'c', locked: false },
	];
	const remove = vi.fn();
	const actions = [
		{ id: 'rename', label: () => 'Rename', icon: () => null!, single: true, run: () => undefined },
		{
			id: 'delete',
			label: () => 'Delete',
			icon: () => null!,
			destructive: true,
			key: 'Delete',
			when: (items) => items.every((item) => !item.locked),
			run: remove,
		},
	] satisfies ListAction<Row>[];
	const model = (overrides: Partial<ListOptions<Row, string>> = {}) =>
		new ListModel<Row>({
			t: (key) => key,
			name: () => 'Rows',
			items: () => rows,
			id: (row) => row.id,
			label: (row) => row.id,
			actions: () => actions,
			open: () => undefined,
			openOn: 'double',
			...overrides,
		});

	it('offers single-entry actions only for one, and an action only where it applies', () => {
		const list = model();
		expect(list.actions.forItems([rows[0]]).map((action) => action.id)).toEqual(['rename', 'delete']);
		expect(list.actions.forItems([rows[0], rows[2]]).map((action) => action.id)).toEqual(['delete']);
		expect(list.actions.forItems([rows[0], rows[1]]).map((action) => action.id)).toEqual([]);
	});

	it('acts on the selection from a row inside it, on the row alone from outside', () => {
		const list = model();
		list.toggle(rows[0]);
		list.toggle(rows[2]);
		expect(list.targets(rows[2])).toEqual([rows[0], rows[2]]);
		expect(list.targets(rows[1])).toEqual([rows[1]]);
	});

	it('runs an action by its key on the selection and clears it afterwards', async () => {
		const list = model();
		list.selectAll();
		list.toggle(rows[1]);
		expect(list.handle({ key: 'Delete' } as KeyboardEvent)).toBe(true);
		await Promise.resolve();
		expect(remove).toHaveBeenCalledWith([rows[0], rows[2]]);
		await vi.waitFor(() => expect(list.selected).toEqual([]));
	});

	it('moves with the arrows, extends with Shift and lists its keys for the overview', () => {
		const list = model();
		list.handle({ key: 'ArrowDown' } as KeyboardEvent);
		list.handle({ key: 'ArrowDown', shiftKey: true } as KeyboardEvent);
		expect(list.selected).toEqual([rows[0], rows[1]]);
		list.handle({ key: 'End' } as KeyboardEvent);
		expect(list.selected).toEqual([rows[2]]);
		expect(list.help().map((line) => line.label)).toContain('Delete');
	});

	it('does not clear a newer selection, even if the same entries were selected again', async () => {
		const wait = Promise.withResolvers<void>();
		const run = vi.fn(() => wait.promise);
		const list = model({ actions: () => [{ ...actions[1], run }] });
		list.only(rows[0]);
		const pending = list.run(list.actions.forItems(list.selected)[0], list.selected);
		list.only(rows[2]);
		list.only(rows[0]);
		wait.resolve();
		await pending;
		expect(list.selected).toEqual([rows[0]]);
	});

	it('does not clear a different selection after deleting an unmarked row', async () => {
		const list = model();
		list.only(rows[0]);
		await list.run(actions[1], [rows[2]]);
		expect(list.selected).toEqual([rows[0]]);
	});

	it('rechecks the current command, each row and its permissions just before dispatch', async () => {
		const run = vi.fn();
		let current = rows.slice();
		let enabled = true;
		const list = model({ actions: () => (enabled ? [{ ...actions[1], run }] : []), items: () => current });
		const items = [rows[0], rows[2]];
		const action = list.actions.forItems(items)[0];
		current = [rows[0], { ...rows[2], locked: true }];
		await list.run(action, items);
		current = [rows[0]];
		await list.run(action, items);
		current = rows;
		enabled = false;
		await list.run(action, items);
		expect(run).not.toHaveBeenCalled();
	});

	it('coalesces a key and a button for the same entry, permits another and releases on failure', async () => {
		const first = Promise.withResolvers<void>();
		const run = vi
			.fn<(entries: Row[]) => Promise<void>>()
			.mockImplementationOnce(() => first.promise)
			.mockResolvedValue(undefined);
		const list = model({ actions: () => [{ ...actions[1], run }] });
		list.only(rows[0]);
		const action = list.actions.forItems(list.selected)[0];
		const pending = list.run(action, list.selected);
		expect(list.handle({ key: 'Delete' } as KeyboardEvent)).toBe(true);
		await list.run(action, [rows[2]]);
		first.reject(new Error('connection'));
		await expect(pending).rejects.toThrow('connection');
		await list.run(action, [rows[0]]);
		expect(run.mock.calls).toEqual([[[rows[0]]], [[rows[2]]], [[rows[0]]]]);
	});

	it('never runs a submenu itself or a choice that disappeared before activation', async () => {
		const move = vi.fn();
		let folders = ['initial'];
		const menu: ListAction<Row> = {
			id: 'move',
			label: () => 'Move',
			icon: () => null!,
			choices: (items) => folders.map((id) => ({ id, label: id, run: () => move(items, id) })),
		};
		const list = model({ actions: () => [menu] });
		list.only(rows[0]);
		await list.run(menu, list.selected);
		folders = ['remaining'];
		await list.run(menu, list.selected, 'initial');
		expect(move).not.toHaveBeenCalled();
		await list.run(menu, list.selected, 'remaining');
		expect(move).toHaveBeenCalledWith([rows[0]], 'remaining');
	});

	it('allows the open mail outside the visible filter without using a stale copy', async () => {
		const opened = { ...rows[1], locked: false };
		const run = vi.fn();
		const list = model({ actions: () => [{ ...actions[1], run }], items: () => [], detail: () => opened });
		await list.run(actions[1], [rows[1]]);
		expect(run).toHaveBeenCalledWith([opened]);
	});
});
