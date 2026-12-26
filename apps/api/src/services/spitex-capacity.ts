import { inScope, asTenantSystem, type Tx } from '@clinks/db/scope';
import type { WindowChange } from '@clinks/contracts/spitex-capacity';
import { byWindow, capacityAccess, dutyDays, type CapacityPlan } from '@clinks/domain/spitex-capacity';
import { roleGrants } from '@clinks/domain/permissions';
import { shiftDate } from '@clinks/domain/swiss-holidays';
import { ApiError, forbidden } from '../errors.ts';
import { uuid } from '../crypto.ts';
import type { AccessClaims } from '../tokens.ts';
import { audit } from './audit.ts';
import type { Caller, Services } from './context.ts';
import { activeRole, type MemberScope, type PlanningScope } from './permissions.ts';
import { reserveStaff } from './staff-lock.ts';
import { eligibleTeam } from './spitex-reserve.ts';

/** Resolve rights inside the transaction. A stale token never grants the former team access. */
export async function capacityContext(tx: Tx, scope: MemberScope) {
	const { tenantId, userId } = scope;
	const tenant = await tx
		.selectFrom('tenants')
		.select(['timeZone', 'enabledModules'])
		.where('id', '=', tenantId)
		.forShare()
		.executeTakeFirst();
	const role = await activeRole(tx, tenantId, userId);
	const access = capacityAccess((p) => roleGrants(role, p));
	if (!tenant?.enabledModules.includes('spitex') || !access.read) throw forbidden();
	return { timeZone: tenant.timeZone, write: access.write };
}

export async function capacityStaff(tx: Tx, scope: PlanningScope, ids: string[]) {
	if (!ids.length) return [];
	// A planning lead may have no access to personnel files. Only read the workload and active flag.
	const facets = await asTenantSystem(tx, scope, (tx) =>
		tx
			.selectFrom('employee_facets')
			.select(['userId', 'active', 'weeklyTargetMinutes'])
			.where('tenantId', '=', scope.tenantId)
			.where('userId', 'in', ids)
			.execute(),
	);
	const byUser = new Map(facets.map((f) => [f.userId, f]));
	return ids
		.filter((id) => byUser.get(id)?.active !== false)
		.map((userId) => ({ userId, fallback: byUser.get(userId)?.weeklyTargetMinutes ?? null }));
}

/** Just the projected week for active, assignable members. Never expose a leave reason or actual hours. */
export async function projectWeek(
	tx: Tx,
	scope: PlanningScope,
	weekStart: string,
	members: Awaited<ReturnType<typeof capacityStaff>>,
) {
	if (!members.length) return [];
	const end = shiftDate(weekStart, 6);
	const { tenantId } = scope;
	const ids = members.map((m) => m.userId);
	const windows = await tx
		.selectFrom('spitexWorkWindows')
		.select(['userId', 'revision', 'windows'])
		.where('tenantId', '=', tenantId)
		.where('weekStart', '=', weekStart)
		.where('userId', 'in', ids)
		.execute();
	return asTenantSystem(tx, scope, async (tx) => {
		const vacations = await tx
			.selectFrom('vacation_requests')
			.select(['userId', 'startsOn', 'endsOn', 'startsPm', 'endsAm'])
			.where('tenantId', '=', tenantId)
			.where('userId', 'in', ids)
			.where('status', '=', 'approved')
			.where('startsOn', '<=', end)
			.where('endsOn', '>=', weekStart)
			.execute();
		const days = await tx
			.selectFrom('work_time_days')
			.select(['userId', 'date', 'kind', 'half'])
			.where('tenantId', '=', tenantId)
			.where('userId', 'in', ids)
			.where('date', '>=', weekStart)
			.where('date', '<=', end)
			.execute();
		const accounts = await tx
			.selectFrom('work_time_accounts')
			.select(['userId', 'year', 'canton'])
			.where('tenantId', '=', tenantId)
			.where('userId', 'in', ids)
			.where('year', 'in', [Number(weekStart.slice(0, 4)), Number(end.slice(0, 4))])
			.execute();
		const targets = await tx
			.selectFrom('employee_target_times')
			.select(['userId', 'validFrom', 'weeklyTargetMinutes'])
			.where('tenantId', '=', tenantId)
			.where('userId', 'in', ids)
			.execute();
		return members.map(({ userId, fallback }) => {
			const mine = (row: { userId: string }) => row.userId === userId;
			const stored = windows.find(mine);
			return {
				userId,
				revision: stored?.revision ?? 0,
				windows: stored?.windows ?? [],
				days: dutyDays(weekStart, {
					fallback,
					days: days.filter(mine),
					vacations: vacations.filter(mine),
					accounts: accounts.filter(mine),
					targets: targets.filter(mine),
				}),
			};
		});
	});
}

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
	services: Services,
	claims: AccessClaims,
	request: { weekStart: string } | WindowChange,
	caller: Caller,
): Promise<CapacityPlan> {
	if (!claims.tenant_id) throw forbidden();
	const scope = { tenantId: claims.tenant_id, userId: claims.sub };
	return inScope(services.db, scope, async (tx) => {
		const access = await capacityContext(tx, scope);
		if ('windows' in request && !access.write) throw forbidden();
		const team = await capacityStaff(tx, scope, await eligibleTeam(tx, scope.tenantId));
		if ('windows' in request) {
			if (!team.some((m) => m.userId === request.userId)) throw new ApiError(404, 'error.ws.not_found');
			await saveWindows(tx, scope, request, caller);
		}
		return {
			weekStart: request.weekStart,
			timeZone: access.timeZone,
			people: await projectWeek(tx, scope, request.weekStart, team),
		};
	});
}
