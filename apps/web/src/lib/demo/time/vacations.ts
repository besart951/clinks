import type { VacationCommand } from '@clinks/contracts/vacations';
import { vacationCommand } from '@clinks/contracts/vacations';
import { newId } from '@clinks/domain/ids';
import { vacationDecisionError, vacationDecisions } from '@clinks/domain/vacation-decision';
import { vacationBusy, type VacationRequest } from '@clinks/domain/vacations';
import type { TableReader } from '../../data/database.ts';
import { stamp, type TableRequest } from '../../data/database.ts';
import { appendAudit, type RequestContext } from '../../data/repository.ts';
import type { VacationDecision } from '../../data/time/vacations.ts';
import type { DemoBookingStore } from '../booking/state.ts';
import { allowedCaller, mockError } from '../repository.ts';
import { approve, cancel } from './vacation-days.ts';
import { notice } from './vacation-requests.ts';

function target(
	db: TableReader,
	ctx: RequestContext,
	cmd: VacationCommand,
	scope: ReturnType<typeof allowedCaller>,
	now: Date,
) {
	const { tenantId, actorId } = scope;
	if (cmd.action === 'direct') {
		const member = db.table('memberships').find((m) => m.tenantId === tenantId && m.userId === cmd.input.userId);
		if (!member) throw mockError(ctx, 'forbidden', 'error.forbidden');
		return stamp<VacationRequest>(
			{
				...cmd.input,
				userId: member.userId,
				id: newId(),
				tenantId,
				status: 'pending',
				reason: '',
				decidedAt: null,
				decidedBy: null,
			},
			now,
		);
	}
	const row = db.table('vacationRequests').find((r) => r.id === cmd.id && r.tenantId === tenantId);
	const error = vacationDecisionError(cmd, row, actorId);
	if (error === 'forbidden') throw mockError(ctx, 'forbidden', 'error.forbidden');
	if (error || !row) throw mockError(ctx, 'conflict', 'error.conflict');
	return row;
}

export function demoVacations(
	db: TableRequest,
	ctx: RequestContext,
	bookings: Pick<DemoBookingStore, 'saveVacations'>,
	clock: () => Date = () => new Date(),
): VacationDecision {
	return (command) => {
		let publish: (() => void) | undefined;
		return db.request(
			() => {
				const parsed = vacationCommand.safeParse(command);
				if (!parsed.success) throw mockError(ctx, 'validation', 'error.validation');
				const cmd = parsed.data;
				const decision = vacationDecisions[cmd.action];
				const scope = allowedCaller(ctx, decision.permission);
				const { tenantId, actorId } = scope;
				const now = clock();
				const row = target(db, ctx, cmd, scope, now);
				if (cmd.action === 'direct' || cmd.action === 'approve') {
					const conflicts = approve(db, ctx, row, cmd.confirm, now);
					if (conflicts) return { conflicts, saved: false };
				}
				if (cmd.action === 'cancel') cancel(db, ctx, row, now);
				const requests = db.table('vacationRequests');
				if (cmd.action === 'direct') requests.push(row);
				else row.revision++;
				row.status = decision.to;
				row.reason = 'reason' in cmd ? cmd.reason : '';
				row.decidedAt = now.toISOString();
				row.decidedBy = actorId;
				row.updatedAt = now.toISOString();
				notice(db, ctx, row);
				appendAudit(db, {
					tenantId,
					actorId,
					action: 'vacation_request.' + row.status,
					target: { kind: 'vacation_request', id: row.id, label: row.startsOn },
				});
				// The calendar projection is persisted after the workspace write and before change notifications.
				publish = () => bookings.saveVacations(tenantId, vacationBusy(requests.filter((r) => r.tenantId === tenantId)));
				return { conflicts: 0, saved: true };
			},
			['vacationRequests', 'workDays', 'notifications', 'audit'],
			() => publish?.(),
		);
	};
}
