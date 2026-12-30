import { expect, it, vi } from 'vitest';
import { PlannerModel } from '../src/lib/features/planner/planner.svelte.ts';
import { workspaceActions } from '../src/lib/state/actions.ts';
import { localize, setup } from './support/demo.ts';

async function board() {
	const { as, api, context, db } = setup();
	const user = as('besi@stille.ch');
	const session = { user, tenantId: context.tenantId(), can: context.can, hasModule: context.booked, scopeVersion: 0 };
	const notify = { error: vi.fn(), success: vi.fn() };
	const model = new PlannerModel({ changes: db, api, session, ...workspaceActions(localize, notify) });
	const tasks = await api.tasks.list();
	model.resource.data = { tasks, contacts: [] };
	const row = model.column('todo').find((task) => !task.reportVisitId)!;
	return { model, row, repo: api.tasks, session, notify };
}

it('saves two moves in gesture order even when the first takes longer', async () => {
	const { model, row, repo, notify } = await board();
	const saved = repo.update.bind(repo);
	const hold = Promise.withResolvers<void>();
	const update = vi.spyOn(repo, 'update').mockImplementationOnce(async (...args) => {
		await hold.promise;
		return saved(...args);
	});
	const first = model.moveTo(row, 'in_progress', 0);
	await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(1));
	const next = model.moveTo(model.find(row.id)!, 'review', 0);
	expect(model.find(row.id)?.status).toBe('review');
	await model.resource.reload(true);
	const during = model.find(row.id)?.status;
	hold.resolve();
	await Promise.all([first, next]);
	expect((await repo.get(row.id)).status).toBe('review');
	expect(during).toBe('review');
	expect(update.mock.calls.map((call) => call[1])).toEqual([row.revision, row.revision + 1]);
	expect(notify.error).not.toHaveBeenCalled();
});

it('never overwrites an unseen revision that changed the status', async () => {
	const { model, row, repo, notify } = await board();
	await repo.update(row.id, row.revision, { status: 'done' });
	await model.moveTo(row, 'review', 0);
	expect((await repo.get(row.id)).status).toBe('done');
	expect(notify.error).toHaveBeenCalledWith('[error.conflict]');
});

it('does not let a delayed undo move a task again after another user change', async () => {
	const { model, row, repo, notify } = await board();
	await model.moveTo(row, 'review', 0);
	const undo = notify.success.mock.calls[0][1].action.onClick;
	const current = await repo.get(row.id);
	await repo.update(row.id, current.revision, { status: 'done' });
	await model.resource.reload(true);
	await undo();
	expect((await repo.get(row.id)).status).toBe('done');
	expect(notify.error).toHaveBeenCalledWith('[error.conflict]');
});

it('rejects an old undo after switching away and back to the workspace', async () => {
	const { model, row, repo, session, notify } = await board();
	await model.moveTo(row, 'review', 0);
	const undo = notify.success.mock.calls[0][1].action.onClick;
	session.scopeVersion++;
	await undo();
	expect((await repo.get(row.id)).status).toBe('review');
	expect(notify.error).toHaveBeenCalledWith('[error.unauthorized]');
});

it('rolls back two queued gestures if the first write fails, then accepts a fresh command', async () => {
	const { model, row, repo } = await board();
	const update = vi.spyOn(repo, 'update').mockRejectedValueOnce(new Error('offline'));
	const first = model.moveTo(row, 'review', 0);
	const second = model.moveTo(model.find(row.id)!, 'in_progress', 0);
	await Promise.all([first, second]);
	expect(update).toHaveBeenCalledTimes(1);
	expect(model.find(row.id)?.status).toBe('todo');
	await model.moveTo(model.find(row.id)!, 'done', 0);
	expect((await repo.get(row.id)).status).toBe('done');
});

it('preserves unrelated edits when undoing a gesture', async () => {
	const { model, row, repo, notify } = await board();
	await model.moveTo(row, 'review', 0);
	const undo = notify.success.mock.calls[0][1].action.onClick;
	const current = await repo.get(row.id);
	await repo.update(row.id, current.revision, { title: 'Renamed' });
	await undo();
	expect(await repo.get(row.id)).toMatchObject({ title: 'Renamed', status: row.status, order: row.order });
});
