import { expect, it, vi } from 'vitest';
import { Resource } from '../src/lib/state/resource.svelte.ts';
import type { TableChanges } from '../src/lib/data/table-changes.ts';
import type { TableName } from '../src/lib/data/snapshot.ts';

function setup() {
	const listeners = new Set<(table: TableName) => void>();
	const changes: TableChanges = {
		on(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
	};
	const invalidate = (...tables: TableName[]) => {
		for (const table of tables) for (const listener of listeners) listener(table);
	};
	const load = vi.fn(async () => 'current');
	const initialize = vi.fn();
	const resource = new Resource(
		changes,
		['parties', 'partyRoles', 'partyPeople', 'labels', 'labelGroups'],
		load,
		initialize,
	);
	return { resource, invalidate, load, initialize };
}
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

it('reads a fresh contact once for all changed tables in the same sync batch', async () => {
	const { resource, load, invalidate, initialize } = setup();
	const close = resource.connect();
	await settle();
	expect(load).toHaveBeenCalledOnce();
	invalidate('parties', 'partyRoles', 'partyPeople', 'labels', 'labelGroups', 'tasks');
	await settle();
	expect(load).toHaveBeenCalledTimes(2);
	expect(initialize).toHaveBeenCalledOnce();
	invalidate('labels');
	await settle();
	expect(load).toHaveBeenCalledTimes(3);
	close();
});
it('invalidates the stale response immediately but cancels a queued read on disconnect', async () => {
	const { resource, load, invalidate, initialize } = setup();
	const late = Promise.withResolvers<string>();
	load.mockReturnValueOnce(late.promise);
	const close = resource.connect();
	late.resolve('previous');
	invalidate('labels');
	close();
	await settle();
	expect(load).toHaveBeenCalledOnce();
	expect(initialize).not.toHaveBeenCalled();
	expect(resource.data).toBeNull();
});
it('keeps an explicit reload and honours the next change, including in the same turn', async () => {
	const { resource, load, invalidate } = setup();
	const close = resource.connect();
	await settle();
	const first = Promise.withResolvers<string>();
	load.mockReturnValueOnce(first.promise);
	invalidate('partyPeople');
	const started = resource.reload(true);
	invalidate('partyRoles', 'parties');
	await settle();
	first.resolve('outdated');
	await started;
	expect(load).toHaveBeenCalledTimes(3);
	expect(resource.value).toBe('current');
	close();
});
