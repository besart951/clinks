import type { AssignSuggestion, SuggestionList } from '@clinks/contracts/spitex-suggestions';
import { type Tx } from '@clinks/db/scope';
import { matchesSuggestion } from '@clinks/domain/spitex-suggestions';
import { ApiError } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Caller, Services, WithConfig } from '../context.ts';
import type { MemberScope } from '../permissions.ts';
import { reserveStaff } from '../staff-lock.ts';
import { loadVisitReserve } from './reserve-record.ts';
import { applyReserve } from './reserve.ts';
import { withPlanAccess } from './planning-access.ts';
import { available } from './staff-availability.ts';

type Dependencies = Pick<Services, 'db' | 'now'> & WithConfig<'WEB_ORIGIN'>;

const changed = () => new ApiError(409, 'error.ws.suggestion_changed');

async function planningVisit(tx: Tx, scope: MemberScope, id: string, write: boolean) {
	const snapshot = await loadVisitReserve(tx, scope.tenantId, id, write);
	const { assigneeId, status } = snapshot.current;
	if (assigneeId || status === 'done' || status === 'cancelled') throw changed();
	return snapshot;
}

export async function visitSuggestions(
	services: Pick<Services, 'db' | 'now'>,
	claims: AccessClaims,
	id: string,
): Promise<SuggestionList> {
	return withPlanAccess(services, claims, 'capacity.write', async (tx, scope, timeZone) => {
		const snapshot = await planningVisit(tx, scope, id, false);
		const { current } = snapshot;
		const people = await available(tx, scope, timeZone, current, current.eligibleUserIds, services.now());
		return { revision: current.revision, timeZone, reserve: current.candidates.length > 0, people };
	});
}

export async function assignSuggestion(
	services: Dependencies,
	claims: AccessClaims,
	id: string,
	selection: AssignSuggestion,
	caller: Caller,
) {
	return withPlanAccess(services, claims, 'capacity.write', async (tx, scope, timeZone) => {
		const snapshot = await planningVisit(tx, scope, id, true);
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
	});
}
