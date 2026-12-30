import { inScope } from '@clinks/db/scope';
import type { Services } from '../context.ts';
import { reconcile } from './report-reminder.ts';

export async function processReportTasks(services: Pick<Services, 'db' | 'now'>) {
	const now = services.now();
	const jobs = await services.db
		.selectFrom('auth.reportTaskChecks')
		.select(['tenantId', 'appointmentId', 'dueAt'])
		.where('dueAt', '<=', now)
		.orderBy('dueAt')
		.limit(100)
		.execute();
	for (const job of jobs) {
		try {
			await inScope(services.db, { tenantId: job.tenantId, userId: null }, async (tx) => {
				// Consume in the same transaction as the task and audit. Another worker
				// skips the lock. A concurrent upload can enqueue the next check on commit.
				const claim = await tx
					.selectFrom('auth.reportTaskChecks')
					.select('appointmentId')
					.where('appointmentId', '=', job.appointmentId)
					.where('tenantId', '=', job.tenantId)
					.where('dueAt', '<=', now)
					.forUpdate()
					.skipLocked()
					.executeTakeFirst();
				if (!claim) return;
				await tx.deleteFrom('auth.reportTaskChecks').where('appointmentId', '=', job.appointmentId).execute();
				await reconcile(tx, job, now);
			});
		} catch (error) {
			// Do not starve unrelated tenants on a single malformed job. Defer
			// only the failed version, leaving newly queued updates untouched.
			console.error(
				JSON.stringify({ event: 'report_tasks.retry', type: error instanceof Error ? error.name : 'Error' }),
			);
			await services.db
				.updateTable('auth.reportTaskChecks')
				.set({ dueAt: new Date(now.getTime() + 300_000) })
				.where('appointmentId', '=', job.appointmentId)
				.where('tenantId', '=', job.tenantId)
				.where('dueAt', '=', job.dueAt)
				.execute();
		}
	}
}
