import {
	vacationInput,
	type VacationCommand,
	type VacationInput,
	type VacationResult,
} from '@clinks/contracts/vacations';
import { vacationConflict, vacationDates, vacationInterval, type VacationStatus } from '@clinks/domain/vacations';
import { startOfWeek } from '@clinks/domain/dates';
import { asTenantSystem, type Tx } from '@clinks/db/scope';
import { uuid } from '../crypto.ts';
import { ApiError, forbidden } from '../errors.ts';
import type { AccessClaims } from '../tokens.ts';
import { audit } from './audit.ts';
import type { Caller, Services } from './context.ts';
import { withPermission, type MemberScope } from './permissions.ts';
import { reserveStaff } from './staff-lock.ts';

const conflict = () => new ApiError(409, 'error.conflict');

async function notify(tx: Tx, scope: MemberScope, userId: string, status: VacationStatus) {
	const { tenantId } = scope;
	const recipients =
		status === 'pending' || status === 'withdrawn'
			? (
					await tx
						.selectFrom('syncAccess')
						.select(['userId', 'readPermissions'])
						.where('tenantId', '=', tenantId)
						.execute()
				)
					.filter((r) => r.readPermissions.includes('time.approve'))
					.map((r) => r.userId)
			: [userId];
	for (const who of recipients) {
		if (who === scope.userId) continue;
		await tx
			.insertInto('notifications')
			.values({
				id: uuid(),
				tenantId,
				userId: who,
				kind: 'system',
				isRead: false,
				href: '/time?view=vacations',
				message: { key: `ui.ws.vacation.notice_${status}`, params: {} },
			})
			.execute();
	}
}

async function checkDates(tx: Tx, input: VacationInput, id: string) {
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

/** Only the initial personal request travels in the offline queue. A retry must never reopen a decision. */
export async function requestVacation(tx: Tx, scope: MemberScope, id: string, fields: unknown, caller: Caller) {
	const parsed = vacationInput.safeParse(fields);
	if (!parsed.success) throw new ApiError(400, 'error.validation');
	const input = parsed.data;
	if (input.userId !== scope.userId) throw forbidden();
	await reserveStaff(tx, scope.tenantId, [scope.userId]);
	const previous = await tx.selectFrom('vacation_requests').selectAll().where('id', '=', id).executeTakeFirst();
	if (previous) {
		if (previous.userId !== scope.userId || JSON.stringify(vacationInput.parse(previous)) !== JSON.stringify(input))
			throw conflict();
		return;
	}
	await checkDates(tx, input, id);
	await tx
		.insertInto('vacation_requests')
		.values({ ...input, id, tenantId: scope.tenantId })
		.execute();
	await notify(tx, scope, input.userId, 'pending');
	await audit(
		tx,
		{ actorId: scope.userId, tenantId: scope.tenantId, target: id, action: 'vacation_request.created' },
		caller,
	);
}

async function approve(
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
	for (const day of days) {
		const prior = existing.find((d) => d.date === day.date);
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

async function cancel(tx: Tx, id: string, input: VacationInput, now: Date) {
	const weeks = await weeksIn(tx, input);
	const affected = await tx
		.selectFrom('work_time_days')
		.select(['id', 'date', 'note', 'extras'])
		.where('vacationRequestId', '=', id)
		.execute();
	if (affected.some((d) => weeks.some((w) => w.weekStart === startOfWeek(d.date))))
		throw new ApiError(409, 'error.ws.time.week_locked');
	// Retain expenses and notes, but do not leave empty work days that could move the time account start.
	for (const day of affected) {
		if (!day.note && !day.extras.length) await tx.deleteFrom('work_time_days').where('id', '=', day.id).execute();
		else
			await tx
				.updateTable('work_time_days')
				.set((eb) => ({
					kind: 'work',
					half: false,
					vacationRequestId: null,
					revision: eb('revision', '+', 1),
					updatedAt: now,
				}))
				.where('id', '=', day.id)
				.execute();
	}
}

export function decideVacation(
	services: Services,
	claims: AccessClaims,
	cmd: VacationCommand,
	caller: Caller,
): Promise<VacationResult> {
	return withPermission(
		services.db,
		claims,
		cmd.action === 'withdraw' ? 'time.track' : 'time.approve',
		async (tx, scope) => {
			const { tenantId, userId } = scope;
			const now = services.now();
			const id = cmd.action === 'direct' ? uuid() : cmd.id;
			const row =
				cmd.action === 'direct'
					? null
					: await tx.selectFrom('vacation_requests').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
			if (
				cmd.action !== 'direct' &&
				(!row || row.revision !== cmd.revision || row.status !== (cmd.action === 'cancel' ? 'approved' : 'pending'))
			)
				throw conflict();
			const input = cmd.action === 'direct' ? cmd.input : vacationInput.parse(row);
			if (cmd.action === 'withdraw' && input.userId !== userId) throw forbidden();
			await reserveStaff(tx, tenantId, [input.userId]);
			const status = (
				{
					approve: 'approved',
					direct: 'approved',
					reject: 'rejected',
					withdraw: 'withdrawn',
					cancel: 'cancelled',
				} as const
			)[cmd.action];
			if (cmd.action === 'direct' || cmd.action === 'approve') {
				const conflicts = await approve(tx, scope, input, id, cmd.action === 'direct', cmd.confirm, now);
				if (conflicts) return { conflicts, saved: false };
			}
			if (cmd.action === 'cancel') await cancel(tx, id, input, now);
			if (cmd.action !== 'direct')
				await tx
					.updateTable('vacation_requests')
					.set({
						status,
						reason: 'reason' in cmd ? cmd.reason : '',
						decidedBy: userId,
						decidedAt: now,
						revision: cmd.revision + 1,
						updatedAt: now,
					})
					.where('id', '=', id)
					.execute();
			await notify(tx, scope, input.userId, status);
			await audit(tx, { tenantId, actorId: userId, target: id, action: 'vacation_request.' + status }, caller);
			return { conflicts: 0, saved: true };
		},
	);
}
