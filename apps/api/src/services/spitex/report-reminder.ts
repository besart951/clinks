import { type Tx } from '@clinks/db/scope';
import { uuid } from '../../crypto.ts';
import { audit } from '../audit.ts';
import { manuallyCompleted, reportTaskChange } from '@clinks/domain/report-tasks';
import { type Job, reportNeed } from './report-need.ts';

export async function reconcile(tx: Tx, job: Job, now: Date) {
	const { tenantId, appointmentId } = job;
	const task = await tx
		.selectFrom('tasks')
		.select(['id', 'status', 'reportRecipientId', 'revision', 'dueDate'])
		.where('reportVisitId', '=', appointmentId)
		.forUpdate()
		.executeTakeFirst();

	if (manuallyCompleted(task)) return;
	const result = await reportNeed(tx, job, now);
	const reminder = result instanceof Date ? null : result;
	if (result instanceof Date)
		await tx
			.insertInto('auth.reportTaskChecks')
			.values({ ...job, dueAt: result })
			.execute();

	const change = reportTaskChange(task, reminder);
	if (!change) return;
	const id = change.kind === 'created' ? uuid() : change.task.id;
	if (change.kind === 'created') {
		const { reminder } = change;
		await tx
			.insertInto('tasks')
			.values({
				id,
				tenantId,
				reportVisitId: appointmentId,
				reportRecipientId: reminder.recipient,
				title: reminder.title,
				description: '',
				status: 'todo',
				priority: 'medium',
				assigneeIds: JSON.stringify([reminder.recipient]),
				partyId: null,
				labels: '[]',
				checklist: '[]',
				dueDate: reminder.dueDate,
				sortOrder: 0,
				createdAt: now,
				updatedAt: now,
			})
			.execute();
	} else {
		const { task, reminder } = change;
		await tx
			.updateTable('tasks')
			.where('id', '=', id)
			.set({
				revision: task.revision + 1,
				updatedAt: now,
				status: reminder ? 'todo' : 'done',
				reportRecipientId: reminder?.recipient ?? null,
				assigneeIds: JSON.stringify(reminder ? [reminder.recipient] : []),
				...(reminder ? { title: reminder.title, dueDate: reminder.dueDate } : {}),
			})
			.execute();
	}
	await audit(
		tx,
		{
			actorId: null,
			tenantId,
			target: id,
			action: change.kind === 'created' ? 'task.created' : 'task.updated',
			meta: { source: 'automatic', change: change.kind },
		},
		null,
	);
}
