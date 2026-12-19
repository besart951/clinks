import type { Tx } from '@clinks/db/scope';
import { inScope } from '@clinks/db/scope';
import type { ReserveView } from '@clinks/contracts/spitex-reserve';
import { changeReserve, type ReserveCandidate, type ReserveCommand } from '@clinks/domain/spitex-reserve';
import { roleGrants } from '@clinks/domain/permissions';
import { visitWeek } from '@clinks/domain/spitex-release';
import { ApiError, forbidden } from '../errors.ts';
import type { AccessClaims } from '../tokens.ts';
import { audit } from './audit.ts';
import type { Caller, Services } from './context.ts';
import { activeRole, type MemberScope } from './permissions.ts';
import { changeWindow, recordPlanNotices } from './plan-notices.ts';

/** Only real, currently entitled team members can take a visit. An operator account is never a substitute. */
export async function eligibleTeam(tx: Tx, tenantId: string) {
	const rows = await tx
		.selectFrom('memberships')
		.innerJoin('syncAccess', 'syncAccess.id', 'memberships.id')
		.select(['memberships.userId', 'syncAccess.readPermissions'])
		.where('memberships.tenantId', '=', tenantId)
		.where('memberships.platformAccess', '=', false)
		.where('memberships.status', '=', 'active')
		.orderBy('memberships.userId')
		.execute();
	return rows
		.filter((r) => r.readPermissions.includes('spitex.read') || r.readPermissions.includes('spitex.own.read'))
		.map((r) => r.userId);
}

export async function visitReserve(
	services: Services,
	claims: AccessClaims,
	id: string,
	caller: Caller,
	command?: ReserveCommand,
): Promise<ReserveView> {
	const tenantId = claims.tenant_id;
	if (!tenantId) throw forbidden();
	const scope = { tenantId, userId: claims.sub };
	return inScope(services.db, scope, async (tx) => {
		// Team/role mutations lock the tenant for update. Keep eligible members stable through the decision.
		const tenant = await tx
			.selectFrom('tenants')
			.select(['timeZone', 'enabledModules'])
			.where('id', '=', tenantId)
			.forShare()
			.executeTakeFirst();
		const role = await activeRole(tx, tenantId, claims.sub);
		if (
			!tenant?.enabledModules.includes('spitex') ||
			!roleGrants(role, 'spitex.read') ||
			!roleGrants(role, 'spitex.write') ||
			!roleGrants(role, 'calendar.write')
		)
			throw forbidden();

		const snapshot = await loadVisitReserve(tx, tenantId, id, !!command);
		if (!command) return snapshot.view;
		return applyReserve(tx, { services, scope, caller, timeZone: tenant.timeZone }, snapshot, command);
	}).catch(reserveFailure);
}

export function reserveFailure(error: unknown): never {
	// A booked/held slot protects its therapist against a conflicting substitute assignment.
	if ((error as { code?: string })?.code === '23P01') throw new ApiError(409, 'error.conflict');
	throw error;
}

export async function loadVisitReserve(tx: Tx, tenantId: string, id: string, write: boolean) {
	const query = tx
		.selectFrom('appointments')
		.select(['revision', 'status', 'assigneeId', 'reserveState', 'startsAt', 'endsAt', 'published'])
		.where('id', '=', id)
		.where('tenantId', '=', tenantId)
		.where('kind', '=', 'spitex');
	const visit = await (write ? query.forUpdate() : query.forShare()).executeTakeFirst();
	if (!visit) throw new ApiError(404, 'error.ws.not_found');
	const head = await tx
		.selectFrom('spitexVisitReserves')
		.select('sourceLabel')
		.where('tenantId', '=', tenantId)
		.where('id', '=', id)
		.executeTakeFirst();
	const candidates = await tx
		.selectFrom('spitexReserveCandidates')
		.select(['userId', 'status'])
		.where('tenantId', '=', tenantId)
		.where('appointmentId', '=', id)
		.orderBy('position')
		.execute();
	const team = await eligibleTeam(tx, tenantId);
	const current = {
		...visit,
		sourceLabel: head?.sourceLabel ?? null,
		candidates,
		eligibleUserIds: team.filter((uid) => uid !== visit.assigneeId),
	};
	const view: ReserveView = {
		revision: visit.revision,
		sourceLabel: current.sourceLabel,
		candidates,
		eligibleUserIds: current.eligibleUserIds,
		confirmedUserId: visit.reserveState === 'confirmed' ? visit.assigneeId : null,
	};
	return { id, team, current, view, hasHeader: !!head };
}

export async function applyReserve(
	tx: Tx,
	{ services, scope, caller, timeZone }: { services: Services; scope: MemberScope; caller: Caller; timeZone: string },
	{ id, team, current, view, hasHeader }: Awaited<ReturnType<typeof loadVisitReserve>>,
	command: ReserveCommand,
): Promise<ReserveView> {
	const { tenantId } = scope;
	const change = changeReserve(current, command);
	if (!change.ok)
		throw change.reason === 'conflict' ? new ApiError(409, 'error.conflict') : new ApiError(400, 'error.validation');
	if (!change.changed) return view;
	const now = services.now();
	if (command.action !== 'claim' || current.candidates.length)
		await saveDecision(
			tx,
			tenantId,
			id,
			hasHeader,
			command.action === 'claim' ? { ...command, action: 'confirm' } : command,
			change.candidates,
			now,
		);
	// Only changes of the effective assignee touch the assignee column and its scheduling triggers.
	const revision = current.revision + 1;
	await tx
		.updateTable('appointments')
		.set({
			reserveState: change.reserveState,
			revision,
			updatedAt: now,
			...(current.assigneeId !== change.assigneeId ? { assigneeId: change.assigneeId } : {}),
		})
		.where('id', '=', id)
		.execute();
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
	return {
		...view,
		revision,
		candidates: change.candidates,
		eligibleUserIds: team.filter((uid) => uid !== change.assigneeId),
		confirmedUserId: change.reserveState === 'confirmed' ? change.assigneeId : null,
	};
}

async function saveDecision(
	tx: Tx,
	tenantId: string,
	id: string,
	hasHeader: boolean,
	command: ReserveCommand,
	candidates: ReserveCandidate[],
	now: Date,
) {
	if (command.action === 'save') {
		if (!hasHeader) await tx.insertInto('spitexVisitReserves').values({ id, tenantId, sourceLabel: null }).execute();
		await tx.deleteFrom('spitexReserveCandidates').where('appointmentId', '=', id).execute();
		if (candidates.length) {
			await tx
				.insertInto('spitexReserveCandidates')
				.values(candidates.map((candidate, i) => ({ tenantId, appointmentId: id, ...candidate, position: i + 1 })))
				.execute();
		}
	} else {
		await tx
			.updateTable('spitexReserveCandidates')
			.set((eb) => ({
				status: command.action === 'confirm' ? 'confirmed' : 'declined',
				revision: eb('revision', '+', 1),
				updatedAt: now,
			}))
			.where('appointmentId', '=', id)
			.where('userId', '=', command.userId)
			.execute();
	}
}
