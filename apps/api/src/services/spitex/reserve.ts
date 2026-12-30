import { type ReserveView } from '@clinks/contracts/spitex-reserve';
import type { Tx } from '@clinks/db/scope';
import { visitWeek } from '@clinks/domain/spitex-release';
import { changeReserve, type ReserveCommand } from '@clinks/domain/spitex-reserve';
import { ApiError } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services, WithConfig } from '../context.ts';
import { type MemberScope } from '../permissions.ts';
import { changeWindow, recordPlanNotices } from './plan-notices.ts';
import { withPlanAccess } from './planning-access.ts';
import { loadVisitReserve, persistReserve, type VisitReserveRecord } from './reserve-record.ts';

type Dependencies = Pick<Services, 'db' | 'now'> & WithConfig<'WEB_ORIGIN'>;

export async function visitReserve(
	services: Dependencies,
	claims: AccessClaims,
	id: string,
	caller: Caller,
	command?: ReserveCommand,
): Promise<ReserveView> {
	return withPlanAccess(services, claims, 'visits', async (tx, scope, timeZone) => {
		const snapshot = await loadVisitReserve(tx, scope.tenantId, id, !!command);
		if (!command) return snapshot.view;
		return applyReserve(tx, { services, scope, caller, timeZone }, snapshot, command);
	});
}

export async function applyReserve(
	tx: Tx,
	{
		services,
		scope,
		caller,
		timeZone,
	}: { services: Dependencies; scope: MemberScope; caller: Caller; timeZone: string },
	record: VisitReserveRecord,
	command: ReserveCommand,
): Promise<ReserveView> {
	const { tenantId } = scope;
	const { id, current, view } = record;
	const change = changeReserve(current, command);
	if (!change.ok)
		throw change.reason === 'conflict' ? new ApiError(409, 'error.conflict') : new ApiError(400, 'error.validation');
	if (!change.changed) return view;
	const now = services.now();

	const saved = await persistReserve(tx, tenantId, record, command, change, now);
	if (current.published && current.assigneeId !== change.assigneeId) {
		const weekStart = visitWeek(current.startsAt.toISOString(), timeZone);
		const recipients = [current.assigneeId, change.assigneeId].filter((userId): userId is string => userId !== null);
		await recordPlanNotices(
			tx,
			services,
			scope,
			recipients.map((userId) => ({ userId, event: 'changed', weekStart, once: changeWindow(now) })),
		);
	}
	await audit(
		tx,
		{
			tenantId,
			actorId: scope.userId,
			target: id,
			action: 'spitex.reserve.' + command.action,
			meta: command.action === 'save' ? { userIds: command.userIds } : { userId: command.userId },
		},
		caller,
	);

	return saved;
}
