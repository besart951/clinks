import { type Tx } from '@clinks/db/scope';
import type { WindowChange } from '@clinks/contracts/spitex-capacity';
import { byWindow, type CapacityPlan } from '@clinks/domain/spitex-capacity';
import { ApiError } from '../../errors.ts';
import { uuid } from '../../crypto.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services } from '../context.ts';
import { type MemberScope } from '../permissions.ts';
import { reserveStaff } from '../staff-lock.ts';
import { eligibleTeam, capacityStaff } from './planning-team.ts';
import { projectWeek } from './duty-week.ts';
import { withPlanAccess } from './planning-access.ts';

async function saveWindows(tx: Tx, scope: MemberScope, change: WindowChange, caller: Caller) {
	const { weekStart, revision, userId } = change;
	const { tenantId } = scope;
	await reserveStaff(tx, tenantId, [userId]);
	const windows = JSON.stringify([...change.windows].sort(byWindow));
	// Retain even an empty week. Its revision must invalidate already open forms.
	const row =
		revision === 0
			? await tx
					.insertInto('spitexWorkWindows')
					.values({ id: uuid(), tenantId, userId, weekStart, windows })
					.onConflict((oc) => oc.columns(['tenantId', 'weekStart', 'userId']).doNothing())
					.returning('id')
					.executeTakeFirst()
			: await tx
					.updateTable('spitexWorkWindows')
					.set({ windows, updatedAt: new Date(), revision: revision + 1 })
					.where('tenantId', '=', tenantId)
					.where('weekStart', '=', weekStart)
					.where('userId', '=', userId)
					.where('revision', '=', revision)
					.returning('id')
					.executeTakeFirst();
	if (!row) throw new ApiError(409, 'error.conflict');
	await audit(
		tx,
		{ actorId: scope.userId, tenantId, target: row.id, action: 'spitex.windows.updated', meta: { weekStart, userId } },
		caller,
	);
}

export async function capacityWeek(
	services: Pick<Services, 'db'>,
	claims: AccessClaims,
	request: { weekStart: string } | WindowChange,
	caller: Caller,
): Promise<CapacityPlan> {
	const required = 'windows' in request ? 'capacity.write' : 'capacity.read';
	return withPlanAccess(services, claims, required, async (tx, scope, timeZone) => {
		const team = await capacityStaff(tx, scope, await eligibleTeam(tx, scope.tenantId));
		if ('windows' in request) {
			if (!team.some((m) => m.userId === request.userId)) throw new ApiError(404, 'error.ws.not_found');
			await saveWindows(tx, scope, request, caller);
		}
		return {
			weekStart: request.weekStart,
			timeZone,
			people: await projectWeek(tx, scope, request.weekStart, team),
		};
	});
}
