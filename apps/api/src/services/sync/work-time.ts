import { startOfWeek } from '@clinks/domain/dates';
import { changesVacation, weekDecision } from '@clinks/domain/work-time';
import type { Tx } from '@clinks/db/scope';
import { ApiError, forbidden } from '../../errors.ts';
import type { Change } from './validation.ts';
import type { Fields } from './rows.ts';

export type TimeTable = 'work_time_days' | 'work_time_weeks' | 'work_time_blocks';

/** One entry per day. Days recorded twice before this rule stay editable. */
async function checkDay(tx: Tx, userId: string, id: string, before: Fields | null, after: Fields | null) {
	if (changesVacation(before, after)) throw forbidden();
	if (typeof after?.date !== 'string' || after.date === before?.date) return;
	const occupied = await tx
		.selectFrom('work_time_days')
		.select('id')
		.where('userId', '=', userId)
		.where('date', '=', after.date)
		.where('id', '!=', id)
		.executeTakeFirst();
	if (occupied) throw new ApiError(409, 'error.ws.vacation.occupied');
}

/** Moving a day or a block must respect both its old and new week. */
async function checkOpenWeeks(tx: Tx, userId: string, rows: (Fields | null)[]) {
	const weeks = new Set<string>();
	for (const row of rows) {
		if (!row) continue;
		if (row.userId !== userId) throw forbidden();
		if (typeof row.date === 'string') weeks.add(startOfWeek(row.date.slice(0, 10)));
	}
	if (!weeks.size) return;
	const closed = await tx
		.selectFrom('work_time_weeks')
		.select('id')
		.where('userId', '=', userId)
		.where('weekStart', 'in', [...weeks])
		.executeTakeFirst();
	if (closed) throw new ApiError(409, 'error.ws.time.week_locked');
}

export async function workTimeWrite(
	tx: Tx,
	table: TimeTable,
	operation: { op: string; id: string },
	actor: { userId: string; canApprove: boolean },
	{ stored, merged }: Change,
) {
	const next = operation.op === 'DELETE' ? null : merged;
	if (table === 'work_time_weeks') {
		const decision = weekDecision(stored, next, actor.userId, actor.canApprove);
		if (decision === 'deny') throw forbidden();
		return decision;
	}
	if (table === 'work_time_days') await checkDay(tx, actor.userId, operation.id, stored, next);
	await checkOpenWeeks(tx, actor.userId, [stored, next]);
	return 'write';
}
