import { inScope, type Tx } from '@clinks/db/scope';
import type { AssignSuggestion, SuggestionList } from '@clinks/contracts/spitex-suggestions';
import type { CapacityPlan } from '@clinks/domain/spitex-capacity';
import { matchesSuggestion, suggestStaff, visitPeriod, visitWeeks } from '@clinks/domain/spitex-suggestions';
import { ApiError, forbidden } from '../errors.ts';
import type { AccessClaims } from '../tokens.ts';
import type { Caller, Services } from './context.ts';
import type { MemberScope, PlanningScope } from './permissions.ts';
import { capacityContext, capacityStaff, projectWeek } from './spitex-capacity.ts';
import { loadVisitReserve, applyReserve, reserveFailure } from './spitex-reserve.ts';
import { reserveStaff } from './staff-lock.ts';

const changed = () => new ApiError(409, 'error.ws.suggestion_changed');

export async function available(
	tx: Tx,
	scope: PlanningScope,
	timeZone: string,
	current: Awaited<ReturnType<typeof loadVisitReserve>>['current'],
	ids: string[],
	now: Date,
	excludeId?: string,
) {
	const { tenantId } = scope;
	const { startsAt, endsAt } = current;
	const period = visitPeriod(startsAt.toISOString(), endsAt.toISOString(), timeZone);
	// Active holds and online appointment buffers can rule out a slot. Do not reveal
	// details about them or count a reservation a second time in the planned load.
	const taken = await tx
		.selectFrom('auth.bookingSlotReservations')
		.select('assigneeId')
		.where('tenantId', '=', tenantId)
		.where('releasedAt', 'is', null)
		.where((eb) => eb.or([eb('expiresAt', 'is', null), eb('expiresAt', '>', now)]))
		.where('effectiveEnd', '>', startsAt)
		.where('effectiveStart', '<', endsAt)
		.execute();
	const blocked = new Set(taken.map((r) => r.assigneeId));
	const staff = await capacityStaff(
		tx,
		scope,
		ids.filter((id) => !blocked.has(id)),
	);
	if (!staff.length) return [];
	const weeks: CapacityPlan[] = [];
	for (const weekStart of visitWeeks(period)) {
		const people = await projectWeek(tx, scope, weekStart, staff);
		if (!people.some((p) => p.windows.length)) return [];
		weeks.push({ weekStart, timeZone, people });
	}
	const rows = await tx
		.selectFrom('appointments')
		.select(['assigneeId', 'startsAt', 'endsAt', 'status'])
		.where('tenantId', '=', tenantId)
		.where(
			'assigneeId',
			'in',
			staff.map((p) => p.userId),
		)
		.where('status', '!=', 'cancelled')
		.$if(!!excludeId, (q) => q.where('id', '!=', excludeId!))
		.where('endsAt', '>', new Date(period.from))
		.where('startsAt', '<', new Date(period.to))
		.execute();
	return suggestStaff(
		current,
		period,
		weeks,
		rows.map((row) => ({
			assigneeId: row.assigneeId,
			start: row.startsAt.toISOString(),
			end: row.endsAt.toISOString(),
			status: row.status,
		})),
	);
}

async function planningVisit(tx: Tx, scope: MemberScope, id: string, write: boolean) {
	const { timeZone, write: allowed } = await capacityContext(tx, scope);
	if (!allowed) throw forbidden();
	const snapshot = await loadVisitReserve(tx, scope.tenantId, id, write);
	const { assigneeId, status } = snapshot.current;
	if (assigneeId || status === 'done' || status === 'cancelled') throw changed();
	return { snapshot, timeZone };
}

export async function visitSuggestions(services: Services, claims: AccessClaims, id: string): Promise<SuggestionList> {
	if (!claims.tenant_id) throw forbidden();
	const scope = { tenantId: claims.tenant_id, userId: claims.sub };
	return inScope(services.db, scope, async (tx) => {
		const { snapshot, timeZone } = await planningVisit(tx, scope, id, false);
		const { current } = snapshot;
		const people = await available(tx, scope, timeZone, current, current.eligibleUserIds, services.now());
		return { revision: current.revision, timeZone, reserve: current.candidates.length > 0, people };
	});
}

export async function assignSuggestion(
	services: Services,
	claims: AccessClaims,
	id: string,
	selection: AssignSuggestion,
	caller: Caller,
) {
	if (!claims.tenant_id) throw forbidden();
	const scope = { tenantId: claims.tenant_id, userId: claims.sub };
	return inScope(services.db, scope, async (tx) => {
		const { snapshot, timeZone } = await planningVisit(tx, scope, id, true);
		const { current } = snapshot;
		const { revision, userId } = selection;
		if (current.revision !== revision || !current.eligibleUserIds.includes(userId)) throw changed();
		// Different visits can be claimed concurrently. Serialize on the chosen person
		// before re-reading their bookings, absences and confirmed hours.
		await reserveStaff(tx, scope.tenantId, [userId]);
		const people = await available(tx, scope, timeZone, current, [userId], services.now());
		if (!matchesSuggestion(people, selection)) throw changed();
		const saved = await applyReserve(tx, { services, scope, caller, timeZone }, snapshot, {
			action: 'claim',
			revision,
			userId,
		});
		return { revision: saved.revision };
	}).catch(reserveFailure);
}
