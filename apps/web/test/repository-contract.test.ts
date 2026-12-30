import { describe, expect, it } from 'vitest';
import { type Draft, type Repository } from '@clinks/contracts/repository';
import { workspaceSchemas } from '@clinks/contracts/workspace-schemas';
import { newId, type TenantId, type UserId } from '@clinks/domain/ids';
import type { Task } from '@clinks/domain/tasks';
import { emptySnapshot } from '../src/lib/data/database.ts';
import type { RequestContext } from '../src/lib/data/repository.ts';
import { mockDatabase } from '../src/lib/demo/database.ts';
import { TenantRepository } from '../src/lib/demo/repository.ts';
import { SyncedRepository } from '../src/lib/sync/synced-repository.ts';
import { syncedStore } from './support/synced-store.ts';

const task = (): Draft<Task> => ({
	title: 'Visit',
	status: 'todo',
	priority: 'medium',
	assigneeIds: [],
	dueDate: null,
	labels: [],
	order: 0,
	partyId: null,
	checklist: [],
	description: '',
});
const config = {
	table: 'tasks',
	read: 'planner.read',
	write: 'planner.write',
	schema: workspaceSchemas.tasks,
	visible: (row: Task) => row.title !== 'hidden',
} as const;
const demo = (context: RequestContext): Repository<Task> => {
	const db = mockDatabase({
		context,
		localize: context.localize,
		seed: emptySnapshot,
		storage: null,
		conditions: () => ({ minLatency: 0, maxLatency: 0, offline: false, failureRate: 0 }),
		sleep: async () => {},
	});
	return new TenantRepository<'tasks'>(db, context, config);
};
const sync = (context: RequestContext, store = syncedStore()): Repository<Task> =>
	new SyncedRepository<Task>(store, context, config);
function session() {
	const scope = { actor: newId<UserId>(), tenant: newId<TenantId>(), allowed: true, revision: 1 };
	const context: RequestContext = {
		actorId: () => scope.actor,
		scopeVersion: () => scope.revision,
		tenantId: () => scope.tenant,
		can: () => scope.allowed,
		booked: () => true,
		localize: (key) => key,
	};
	return { context, scope };
}

describe.each([
	{ name: 'demo', open: demo },
	{ name: 'PowerSync', open: sync },
])('$name task repository', ({ open }) => {
	it('does not queue reads or writes for a module removed from the tenant', async () => {
		const { context } = session();
		let active = true;
		context.booked = (name) => name === 'planner' && active;
		const repository = open(context);
		const row = await repository.create(task());
		active = false;
		for (const run of [
			() => repository.create(task()),
			() => repository.list(),
			() => repository.get(row.id),
			() => repository.update(row.id, row.revision, { title: 'not saved' }),
			() => repository.remove(row.id),
		])
			await expect(run()).rejects.toMatchObject({ code: 'unauthorized' });
		active = true;
		expect(await repository.list()).toEqual([row]);
	});

	it('restores exactly once and never replaces the next revision with stale undo data', async () => {
		const { context } = session();
		const repo = open(context);
		const item = await repo.create(task());
		await repo.remove(item.id);
		await expect(repo.restore(item)).resolves.toEqual(item);
		const updated = await repo.update(item.id, 1, { title: 'Changed' });
		await expect(repo.restore(item)).rejects.toMatchObject({ code: 'conflict' });
		await expect(repo.create(task(), item.id)).rejects.toMatchObject({ code: 'conflict' });
		await expect(repo.list()).resolves.toEqual([updated]);
	});
	it('rejects stale revisions, hidden rows, invalid fields and a foreign restore', async () => {
		const { scope, context } = session();
		const repo = open(context);
		const item = await repo.create(task());
		await expect(repo.update(item.id, 2, { title: 'New' })).rejects.toMatchObject({ code: 'conflict' });
		await expect(repo.update(item.id, 1, { title: '' })).rejects.toMatchObject({ code: 'validation' });
		await expect(repo.restore({ ...item, id: newId(), tenantId: newId() })).rejects.toMatchObject({
			code: 'unauthorized',
		});
		const hidden = await repo.create({ ...task(), title: 'hidden' });
		await expect(repo.get(hidden.id)).rejects.toMatchObject({ code: 'not_found' });
		await expect(repo.remove(hidden.id)).rejects.toMatchObject({ code: 'not_found' });
		await expect(repo.list()).resolves.toEqual([item]);
		scope.allowed = false;
		await expect(repo.list()).rejects.toMatchObject({ code: 'unauthorized' });
	});
	it('ignores metadata smuggled in a wider patch and preserves the original tenant and creation time', async () => {
		const { context } = session();
		const repo = open(context);
		const item = await repo.create(task());
		const patch = { title: 'New', id: newId(), tenantId: newId(), createdAt: '2000-01-01T00:00:00Z', revision: 98 };
		const next = await repo.update(item.id, 1, patch);
		expect(next).toMatchObject({
			title: 'New',
			id: item.id,
			tenantId: item.tenantId,
			createdAt: item.createdAt,
			revision: 2,
		});
		await expect(repo.get(item.id)).resolves.toEqual(next);
	});
	it('invalidates in-flight operations after returning to the same tenant and actor', async () => {
		const { scope, context } = session();
		const repo = open(context);
		const item = await repo.create(task());
		const read = repo.list();
		const update = repo.update(item.id, item.revision, { title: 'stale' });
		scope.revision += 2;
		await Promise.all([
			expect(read).rejects.toMatchObject({ code: 'unauthorized' }),
			expect(update).rejects.toMatchObject({ code: 'unauthorized' }),
		]);
		await expect(repo.get(item.id)).resolves.toEqual(item);
	});
	it('rejects delayed reads and writes when the caller or tenant changes', async () => {
		const { scope, context } = session();
		const repo = open(context);
		const item = await repo.create(task());
		const initial = { ...scope };
		const read = repo.list();
		scope.actor = newId();
		await expect(read).rejects.toMatchObject({ code: 'unauthorized' });
		Object.assign(scope, initial);
		const update = repo.update(item.id, 1, { title: 'late' });
		scope.tenant = newId();
		await expect(update).rejects.toMatchObject({ code: 'unauthorized' });
		Object.assign(scope, initial);
		await expect(repo.get(item.id)).resolves.toEqual(item);
	});
});

it('rolls the SQL transaction back when access changes after the write', async () => {
	const { scope, context } = session();
	const store = syncedStore();
	const repo = sync(context, store);
	const item = await repo.create(task());
	store.onExecute(() => {
		scope.allowed = false;
	});
	await expect(repo.remove(item.id)).rejects.toMatchObject({ code: 'unauthorized' });
	scope.allowed = true;
	await expect(repo.get(item.id)).resolves.toEqual(item);
});
