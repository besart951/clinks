import { canPlanNeed, canPlanVisit, changedNeedClient, newVisitClient } from '@clinks/domain/client-status';
import { ApiError } from '../../data/api-error.ts';
import { type TableEditor } from '../../data/database.ts';
import { type RequestContext } from '../../data/repository.ts';
import { mockError } from '../repository.ts';
import { MockPlanNotices } from '../spitex/plan-notices.ts';
import { generateVisits } from '../spitex/visit-needs.ts';
import type { DemoBookingStore } from '../booking/state.ts';
import type { DemoRuleMap } from '../rules.ts';
export function planningRules(db: TableEditor, context: RequestContext, bookings?: DemoBookingStore) {
	const plan = new MockPlanNotices(db, context);
	const statusOf = (partyId: string) =>
		db.table('clientFacets').find((entry) => entry.partyId === partyId)?.status ??
		db.table('partyRoles').find((entry) => entry.partyId === partyId && entry.role === 'client')?.status ??
		null;

	return {
		// Spitex visits are the plan: the calendar permission alone does not show them (see the sync streams).
		appointments: {
			label: (row) => row.title,
			check: (before, after) => {
				if (
					(before?.reserveState ?? null) !== (after.reserveState ?? null) ||
					(before?.reserveState && (before.assigneeId !== after.assigneeId || before.kind !== after.kind))
				)
					throw mockError(context, 'conflict', 'error.conflict');
				const partyId = newVisitClient(before, after);
				if (partyId && !canPlanVisit(statusOf(partyId)))
					throw new ApiError('validation', context.localize('error.ws.client_not_plannable'));
			},
			removeTouches: ['visitReserves'],
			after: (before, after) => {
				plan.visitChanged(before, after);
				if (before && !after)
					db.replace(
						'visitReserves',
						db.table('visitReserves').filter((row) => row.id !== before.id || row.tenantId !== before.tenantId),
					);
			},
		},
		spitex_visit_needs: {
			label: (row) => row.title,
			check: (before, after) => {
				const partyId = changedNeedClient(before, after);
				if (partyId && !canPlanNeed(statusOf(partyId)))
					throw new ApiError('validation', context.localize('error.ws.client_need_inactive'));
			},
			touches: ['appointments', 'notifications'],
			after: (before, after) => {
				if (after && (!before || after.startsOn > before.endsOn)) generateVisits(db, after, bookings, plan);
			},
		},
		spitex_week_releases: {
			label: (row) => row.weekStart,
			after: (before, after) => plan.releaseChanged(before, after),
		},
	} satisfies DemoRuleMap;
}
