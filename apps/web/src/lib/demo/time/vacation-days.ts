import { newId } from '@clinks/domain/ids';
import { vacationCancellation, vacationDayChanges } from '@clinks/domain/vacation-decision';
import { vacationInterval, type VacationRequest } from '@clinks/domain/vacations';
import type { WorkDay } from '@clinks/domain/work-time';
import type { TableReader } from '../../data/database.ts';
import { stamp } from '../../data/database.ts';
import { type RequestContext } from '../../data/repository.ts';
import { mockError } from '../repository.ts';
import { checkDates } from './vacation-requests.ts';

export function approve(db: TableReader, ctx: RequestContext, row: VacationRequest, confirm: boolean, now: Date) {
	const { tenantId, userId } = row;
	if (!db.table('memberships').some((m) => m.tenantId === tenantId && m.userId === userId && m.status === 'active'))
		throw mockError(ctx, 'forbidden', 'error.forbidden');
	const dates = checkDates(db, ctx, row);
	if (!confirm) {
		const { start, end } = vacationInterval(row);
		const conflicts = db
			.table('appointments')
			.filter(
				(a) =>
					a.tenantId === tenantId &&
					a.assigneeId === row.userId &&
					a.status !== 'cancelled' &&
					Date.parse(a.start) < end &&
					Date.parse(a.end) > start,
			).length;

		if (conflicts) return conflicts;
	}
	const work = db.table('workDays');
	const existing = work.filter((d) => d.tenantId === tenantId && d.userId === userId);
	for (const { existing: prior, ...day } of vacationDayChanges(dates, existing)) {
		const values = { ...day, kind: 'vacation' as const, vacationRequestId: row.id };
		if (prior) Object.assign(prior, values, { revision: prior.revision + 1, updatedAt: now.toISOString() });
		else work.push(stamp<WorkDay>({ ...values, id: newId(), userId, tenantId, note: '', extras: [] }, now));
	}
	return 0;
}

export function cancel(db: TableReader, ctx: RequestContext, row: VacationRequest, now: Date) {
	const work = db.table('workDays');
	const related = work.filter(
		(d) => d.tenantId === row.tenantId && d.userId === row.userId && d.vacationRequestId === row.id,
	);
	const weeks = db.table('workWeeks').filter((w) => w.tenantId === row.tenantId && w.userId === row.userId);
	const plan = vacationCancellation(related, weeks);
	if (!plan) throw mockError(ctx, 'conflict', 'error.ws.time.week_locked');
	const remove = new Set(plan.remove);
	for (let i = work.length - 1; i >= 0; i--) if (remove.has(work[i])) work.splice(i, 1);
	for (const day of plan.keep) {
		day.kind = 'work';
		day.half = false;
		delete day.vacationRequestId;
		day.revision++;
		day.updatedAt = now.toISOString();
	}
}
