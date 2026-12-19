import { inScope, type Tx } from '@clinks/db/scope';
import type { AppointmentId, PartyId, TenantId } from '@clinks/domain/ids';
import { spitexServices } from '@clinks/domain/appointments';
import { missingVisitReports } from '@clinks/domain/missing-services';
import { startOfMonth } from '@clinks/domain/dates';
import { calendarDateIn } from '@clinks/domain/spitex-release';
import { roleGrants } from '@clinks/domain/permissions';
import { uuid } from '../crypto.ts';
import { pickLocale, translate } from '../i18n.ts';
import { audit } from './audit.ts';
import { activeRole } from './permissions.ts';
import type { Services } from './context.ts';

const dayMs = 24 * 60 * 60_000;
type Job = { tenantId: string; appointmentId: string };
type Reminder = { recipient: string; title: string; dueDate: string };

async function recipient(tx: Tx, tenantId: string, userId: string) {
	const role = await activeRole(tx, tenantId, userId);
	if (
		!roleGrants(role, 'planner.read') ||
		!roleGrants(role, 'spitex.read') ||
		!roleGrants(role, 'spitex.write') ||
		!roleGrants(role, 'calendar.read')
	)
		return null;
	return tx
		.selectFrom('memberships')
		.innerJoin('users', 'users.id', 'memberships.userId')
		.select(['users.id', 'users.locale'])
		.where('memberships.tenantId', '=', tenantId)
		.where('memberships.userId', '=', userId)
		.where('memberships.platformAccess', '=', false)
		.where('memberships.status', '=', 'active')
		.executeTakeFirst();
}

/** #670 is the sole definition of a missing report. Read the one visit and only
 * its own notes or unlinked notes from its local day, never an entire patient file. */
async function assess(tx: Tx, { tenantId, appointmentId }: Job, now: Date): Promise<Reminder | Date | null> {
	const visit = await tx
		.selectFrom('appointments')
		.select(['partyId', 'assigneeId', 'startsAt', 'endsAt', 'service'])
		.where('id', '=', appointmentId)
		.where('kind', '=', 'spitex')
		.where('status', '=', 'done')
		.executeTakeFirst();
	if (!visit?.partyId || !visit.assigneeId) return null;
	const deadline = new Date(visit.endsAt.getTime() + dayMs);
	if (deadline > now) return deadline;
	const tenant = await tx
		.selectFrom('tenants')
		.select(['timeZone', 'enabledModules'])
		.where('id', '=', tenantId)
		.executeTakeFirstOrThrow();
	if (!tenant.enabledModules.includes('spitex') || !tenant.enabledModules.includes('planner')) return null;
	const user = await recipient(tx, tenantId, visit.assigneeId);
	if (!user) return null;
	const partyId = visit.partyId as PartyId;
	const start = visit.startsAt.toISOString();
	const day = calendarDateIn(start, tenant.timeZone);
	const scope = { tenantId: tenantId as TenantId, month: startOfMonth(day), timeZone: tenant.timeZone };
	const notes = await tx
		.selectFrom('spitex_notes')
		.select(['appointmentId', 'date', 'assessment', 'plan', 'subjective', 'objective'])
		.where('partyId', '=', partyId)
		.where('kind', '=', 'spitex')
		.where((eb) =>
			eb.or([eb('appointmentId', '=', appointmentId), eb.and([eb('appointmentId', 'is', null), eb('date', '=', day)])]),
		)
		.execute();
	const [gap] = missingVisitReports(
		scope,
		[
			{
				id: appointmentId as AppointmentId,
				tenantId: scope.tenantId,
				kind: 'spitex',
				status: 'done',
				start,
				partyId,
				service: spitexServices.find((value) => value === visit.service) ?? null,
			},
		],
		notes.map((row) => ({
			...row,
			appointmentId: row.appointmentId as AppointmentId | null,
			tenantId: scope.tenantId,
			partyId,
			kind: 'spitex',
		})),
	);
	if (!gap || gap.unclear) return null;
	return {
		recipient: user.id,
		title: translate(pickLocale(user.locale), 'ui.ws.planner.report_task'),
		dueDate: calendarDateIn(deadline.toISOString(), tenant.timeZone),
	};
}

async function reconcile(tx: Tx, job: Job, now: Date) {
	const { tenantId, appointmentId } = job;
	const task = await tx
		.selectFrom('tasks')
		.select(['id', 'status', 'reportRecipientId', 'revision', 'dueDate'])
		.where('reportVisitId', '=', appointmentId)
		.forUpdate()
		.executeTakeFirst();
	// A deliberate completion is final. System closures clear the recipient so that
	// a later valid reassignment may revive this same row, never a second one.
	if (task?.status === 'done' && task.reportRecipientId) return;
	const result = await assess(tx, job, now);
	const reminder = result instanceof Date ? null : result;
	if (result instanceof Date)
		await tx
			.insertInto('auth.reportTaskChecks')
			.values({ ...job, dueAt: result })
			.execute();
	if (!task && !reminder) return;
	if (task && !reminder && !task.reportRecipientId) return;
	if (task && reminder && task.reportRecipientId === reminder.recipient && task.dueDate === reminder.dueDate) return;
	const id = task?.id ?? uuid();
	if (task) {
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
	} else if (reminder) {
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
	}
	await audit(
		tx,
		{
			actorId: null,
			tenantId,
			target: id,
			action: task ? 'task.updated' : 'task.created',
			meta: { source: 'automatic', change: reminder ? (task ? 'reassigned' : 'created') : 'completed' },
		},
		null,
	);
}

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
			console.error(JSON.stringify({ event: 'report_tasks.retry', type: (error as Error).name }));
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

export function startReportTasks(services: Services) {
	let running = false;
	const timer = setInterval(() => {
		if (running) return;
		running = true;
		void processReportTasks(services)
			.catch((error: unknown) =>
				console.error(JSON.stringify({ event: 'report_tasks.failed', type: (error as Error).name })),
			)
			.finally(() => {
				running = false;
			});
	}, 60_000);
	timer.unref();
	return timer;
}
