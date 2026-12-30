import { vacationInput, type VacationCommand, type VacationResult } from '@clinks/contracts/vacations';
import { type Tx } from '@clinks/db/scope';
import { uuid } from '../../crypto.ts';
import { ApiError, forbidden } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services } from '../context.ts';
import { withPermission, type MemberScope } from '../permissions.ts';
import { reserveStaff } from '../staff-lock.ts';
import { vacationDecisionError, vacationDecisions } from '@clinks/domain/vacation-decision';
import { approve, cancel, checkDates } from './vacation-days.ts';
import { notify } from './vacation-notice.ts';

const conflict = () => new ApiError(409, 'error.conflict');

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

export function decideVacation(
	services: Pick<Services, 'db' | 'now'>,
	claims: AccessClaims,
	cmd: VacationCommand,
	caller: Caller,
): Promise<VacationResult> {
	return withPermission(services.db, claims, vacationDecisions[cmd.action].permission, async (tx, scope) => {
		const { tenantId, userId } = scope;
		const now = services.now();
		const id = cmd.action === 'direct' ? uuid() : cmd.id;
		const row =
			cmd.action === 'direct'
				? null
				: await tx.selectFrom('vacation_requests').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
		if (cmd.action !== 'direct') {
			const error = vacationDecisionError(cmd, row, userId);
			if (error === 'forbidden') throw forbidden();
			if (error) throw conflict();
		}
		const input = cmd.action === 'direct' ? cmd.input : vacationInput.parse(row);
		await reserveStaff(tx, tenantId, [input.userId]);
		const status = vacationDecisions[cmd.action].to;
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
	});
}
