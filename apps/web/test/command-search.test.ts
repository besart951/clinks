import { expect, it, vi } from 'vitest';
import { CommandSearch } from '../src/lib/features/shell/command-search.svelte.ts';
import { workspaceCommands } from '../src/lib/features/shell/command-sources.ts';
import { localize, setup } from './support/demo.ts';

async function office() {
	const { api, as } = setup();
	as('besi@stille.ch');
	const tasks = await api.tasks.list();
	expect(tasks.length).toBeGreaterThan(0);
	const session = { can: (right: string): boolean => right === 'planner.read', hasModule: () => true };
	const search = new CommandSearch(
		workspaceCommands({ api, session, t: localize, i18n: { date: String, dateTime: String } }),
	);
	const read = vi.spyOn(api.tasks, 'list');
	return { search, read, session, tasks };
}
it('a late response cannot repopulate the palette after the planner permission was removed', async () => {
	const { search, read, tasks, session } = await office();
	const old = Promise.withResolvers<typeof tasks>();
	read.mockReturnValueOnce(old.promise);
	const pending = search.load();
	session.can = () => false;
	await search.load();
	old.resolve(tasks);
	await pending;
	expect(read).toHaveBeenCalledOnce();
	expect(search.entries.some((entry) => entry.group === 'tasks')).toBe(false);
	expect(search.loading).toBe(false);
});
it('clears the previous results while reopening and keeps the navigation on a single source failure', async () => {
	const { search, read } = await office();
	await search.load();
	expect(search.entries.some((entry) => entry.group === 'tasks')).toBe(true);
	read.mockRejectedValueOnce(new Error('unavailable'));
	const next = search.load();
	expect(search.entries.some((entry) => entry.group === 'tasks')).toBe(false);
	await next;
	expect(search.entries.some((entry) => entry.group === 'pages')).toBe(true);
	expect(search.loading).toBe(false);
});

it('discarding an open search cancels all late results without waiting for the repositories', async () => {
	const { search, read, tasks } = await office();
	const response = Promise.withResolvers<typeof tasks>();
	read.mockReturnValueOnce(response.promise);
	const pending = search.load();
	search.clear();
	expect(search.loading).toBe(false);
	response.resolve(tasks);
	await pending;
	expect(search.entries).toEqual([]);
});
it('allows independent sources to fail without losing other entries or changing their order', async () => {
	const item = { group: 'actions' as const, label: 'Action', detail: '', path: '/' };
	const search = new CommandSearch([
		async () => [{ ...item, id: 'first' }],
		() => {
			throw new Error('unavailable');
		},
		() => [{ ...item, id: 'last' }],
	]);
	await search.load();
	expect(search.entries.map((entry) => entry.id)).toEqual(['first', 'last']);
});
