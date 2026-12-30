import {
	assignSuggestionInput,
	type AssignSuggestion,
	type SuggestionList,
} from '@clinks/contracts/spitex-suggestions';
import { matchesSuggestion } from '@clinks/domain/spitex-suggestions';
import type { TableRequest } from '../../data/database.ts';
import { type RequestContext } from '../../data/repository.ts';
import type { SuggestionRepository } from '../../data/spitex/capacity.ts';
import type { DemoBookingStore } from '../booking/state.ts';
import { mockError } from '../repository.ts';
import { reserveRecord, reserveTables } from './reserve.ts';
import { planningCaller } from './planning-access.ts';
import { available } from './staff-availability.ts';

export function demoSuggestions(
	db: TableRequest,
	ctx: RequestContext,
	bookings: Pick<DemoBookingStore, 'reservedDuring'>,
): SuggestionRepository {
	function suggestions(id: string) {
		const { tenantId } = planningCaller(ctx, 'capacity.write');
		const tenant = db.table('tenants').find((t) => t.id === tenantId);
		if (!tenant) throw mockError(ctx, 'forbidden', 'error.forbidden');
		const { visit, current, decide } = reserveRecord(db, ctx, id);
		if (visit.assigneeId || visit.status === 'done' || visit.status === 'cancelled')
			throw mockError(ctx, 'conflict', 'error.ws.suggestion_changed');
		const list: SuggestionList = {
			timeZone: tenant.timeZone,
			reserve: current.candidates.length > 0,
			revision: visit.revision,
			people: available(db, bookings, current, {
				tenantId,
				timeZone: tenant.timeZone,
				start: visit.start,
				end: visit.end,
			}),
		};
		return { list, decide };
	}
	function assign(id: string, selection: AssignSuggestion) {
		if (!assignSuggestionInput.safeParse(selection).success) throw mockError(ctx, 'validation', 'error.validation');
		const { list, decide } = suggestions(id);
		if (list.revision !== selection.revision || !matchesSuggestion(list.people, selection))
			throw mockError(ctx, 'conflict', 'error.ws.suggestion_changed');
		const { revision } = decide({ action: 'claim', revision: list.revision, userId: selection.userId });
		return { revision };
	}

	return {
		suggestions: (id) => db.request(() => suggestions(id).list),
		assign: (id, selection) => db.request(() => assign(id, selection), reserveTables),
	};
}
