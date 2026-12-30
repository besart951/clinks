import { expect, it } from 'vitest';
import { newId, type TaskId } from '@clinks/domain/ids';
import { setup } from './support/demo.ts';

function practice() {
	const { api, as, db, context } = setup();
	const user = as('besi@stille.ch', 'Stille Spitex Seeland');
	const tenantId = context.tenantId()!;
	const visit = db.table('appointments').find((a) => a.tenantId === tenantId && a.kind === 'spitex')!;
	visit.assigneeId = user.id;
	const existing = db.table('tasks').find((t) => t.tenantId === tenantId)!;
	const row = {
		...existing,
		id: newId<TaskId>(),
		reportVisitId: visit.id,
		reportRecipientId: user.id,
		assigneeIds: [user.id],
		title: 'Bericht nachtragen',
		description: '',
		labels: [],
		checklist: [],
		partyId: null,
		status: 'todo' as const,
		priority: 'medium' as const,
		dueDate: null,
	};
	db.table('tasks').push(row);
	return { repo: api.tasks, row, existing };
}

it('restricts an automatic reminder to status and order, and keeps manual completion final', async () => {
	const { repo, row, existing } = practice();
	for (const patch of [{ priority: 'urgent' as const }, { dueDate: '2030-06-13' }, { title: 'Other' }]) {
		await expect(repo.update(row.id, row.revision, patch)).rejects.toMatchObject({ code: 'forbidden' });
	}
	const closed = await repo.update(row.id, row.revision, { status: 'done', order: 15 });
	await expect(repo.update(row.id, closed.revision, { status: 'todo' })).rejects.toMatchObject({ code: 'forbidden' });
	await expect(repo.remove(row.id)).rejects.toMatchObject({ code: 'forbidden' });
	expect((await repo.update(existing.id, existing.revision, { priority: 'urgent' })).priority).toBe('urgent');
});
