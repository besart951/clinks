import { type VacationInput } from '@clinks/contracts/vacations';
import { asTenantSystem, type Tx } from '@clinks/db/scope';
import { startOfWeek } from '@clinks/domain/dates';
import { vacationConflict, vacationDates, vacationInterval } from '@clinks/domain/vacations';
import { uuid } from '../../crypto.ts';
import { ApiError, forbidden } from '../../errors.ts';
import { type MemberScope } from '../permissions.ts';
import { vacationCancellation, vacationDayChanges } from '@clinks/domain/vacation-decision';

export async function checkDates(tx: Tx, input: VacationInput, id: string) {
	const { userId, startsOn, endsOn } = input;
	const accounts = await tx
		.selectFrom('work_time_accounts')
		.select(['year', 'canton', 'employedFrom', 'employedUntil'])
		.where('userId', '=', userId)
		.execute();
	const days = vacationDates(input, accounts);
	const existing = await tx
		.selectFrom('work_time_days')
		.select(['id', 'date', 'kind'])
		.where('userId', '=', userId)
		.where('date', '>=', startsOn)
		.where('date', '<=', endsOn)
		.execute();
	const weeks = await weeksIn(tx, input);
	const blocks = await tx
		.selectFrom('work_time_blocks')
		.select('date')
		.where('userId', '=', userId)
		.where('date', '>=', startsOn)
		.where('date', '<=', endsOn)
		.execute();
	const problem = vacationConflict(days, existing, weeks, blocks);
	if (problem) throw new ApiError(409, problem);
	const overlap = await tx
		.selectFrom('vacation_requests')
		.select('id')
		.where('userId', '=', userId)
		.where('id', '!=', id)
		.where('status', 'in', ['approved', 'pending'])
		.where('startsOn', '<=', endsOn)
		.where('endsOn', '>=', startsOn)
		.executeTakeFirst();
	if (overlap) throw new ApiError(409, 'error.ws.vacation.occupied');
	return { days, existing };
}
function weeksIn(tx: Tx, input: VacationInput) {
	return tx
		.selectFrom('work_time_weeks')
		.select('weekStart')
		.where('userId', '=', input.userId)
		.where('weekStart', '>=', startOfWeek(input.startsOn))
		.where('weekStart', '<=', startOfWeek(input.endsOn))
		.execute();
}

export async function approve(
	tx: Tx,
	scope: MemberScope,
	input: VacationInput,
	id: string,
	direct: boolean,
	confirm: boolean,
	now: Date,
) {
	const { tenantId } = scope;
	const { userId } = input;
	const member = await tx
		.selectFrom('memberships')
		.select('id')
		.where('tenantId', '=', tenantId)
		.where('userId', '=', userId)
		.where('status', '=', 'active')
		.where('platformAccess', '=', false)
		.executeTakeFirst();
	if (!member) throw forbidden();
	const { days, existing } = await checkDates(tx, input, id);
	const { start, end } = vacationInterval(input);
	if (!confirm) {
		const conflicts = await asTenantSystem(tx, scope, async (tx) =>
			tx
				.selectFrom('appointments')
				.select(({ fn }) => fn.countAll().as('n'))
				.where('tenantId', '=', tenantId)
				.where('assigneeId', '=', userId)
				.where('status', '!=', 'cancelled')
				.where('startsAt', '<', new Date(end))
				.where('endsAt', '>', new Date(start))
				.executeTakeFirstOrThrow(),
		);
		if (Number(conflicts.n)) return Number(conflicts.n);
	}
	if (direct)
		await tx
			.insertInto('vacation_requests')
			.values({ ...input, id, tenantId, status: 'approved', decidedAt: now, decidedBy: scope.userId })
			.execute();
	const fresh = [];
	for (const { existing: prior, ...day } of vacationDayChanges(days, existing)) {
		const values = { ...day, kind: 'vacation', vacationRequestId: id };
		if (prior)
			await tx
				.updateTable('work_time_days')
				.set((eb) => ({ ...values, revision: eb('revision', '+', 1), updatedAt: now }))
				.where('id', '=', prior.id)
				.execute();
		else fresh.push({ ...values, id: uuid(), tenantId, userId, extras: '[]' });
	}
	if (fresh.length) await tx.insertInto('work_time_days').values(fresh).execute();
	return 0;
}

export async function cancel(tx: Tx, id: string, input: VacationInput, now: Date) {
	const weeks = await weeksIn(tx, input);
	const affected = await tx
		.selectFrom('work_time_days')
		.select(['id', 'date', 'note', 'extras'])
		.where('vacationRequestId', '=', id)
		.execute();

	const plan = vacationCancellation(affected, weeks);
	if (!plan) throw new ApiError(409, 'error.ws.time.week_locked');
	if (plan.remove.length)
		await tx
			.deleteFrom('work_time_days')
			.where(
				'id',
				'in',
				plan.remove.map((d) => d.id),
			)
			.execute();
	if (plan.keep.length)
		await tx
			.updateTable('work_time_days')
			.set((eb) => ({
				kind: 'work',
				half: false,
				vacationRequestId: null,
				revision: eb('revision', '+', 1),
				updatedAt: now,
			}))
			.where(
				'id',
				'in',
				plan.keep.map((d) => d.id),
			)
			.execute();
}
