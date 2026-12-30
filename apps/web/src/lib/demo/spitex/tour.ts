import { planCommand } from '@clinks/contracts/tour';
import { canPlanNeed, canPlanVisit } from '@clinks/domain/client-status';
import { startOfWeek } from '@clinks/domain/dates';
import { shiftDate } from '@clinks/domain/swiss-holidays';
import { findPlacement, matchesPlacement, selectable, tourDay } from '@clinks/domain/tour-slots';
import { calendarDateIn } from '@clinks/domain/zoned-day';
import { type TableRequest } from '../../data/database.ts';
import { appendAudit, type RequestContext } from '../../data/repository.ts';
import type { TourRepository } from '../../data/spitex/capacity.ts';
import type { DemoBookingStore } from '../booking/state.ts';
import { planningCaller } from './planning-access.ts';
import { demoWeek } from './duty-week.ts';
import { mockError } from '../repository.ts';
import { MockPlanNotices } from './plan-notices.ts';
import { reviseDemoPlan } from './tour-plan.ts';
import { fillDemoWeek } from './tour-week.ts';
export function demoTour(db: TableRequest, ctx: RequestContext, bookings: DemoBookingStore): TourRepository {
	const conflict = () => mockError(ctx, 'conflict', 'error.conflict');
	function access(partyId?: string | null, repeat = false) {
		const { tenantId, actorId } = planningCaller(ctx, 'tour');
		const zone = db.table('tenants').find((r) => r.id === tenantId)!.timeZone;
		const party = db.table('parties').find((p) => p.tenantId === tenantId && p.id === partyId);
		if (partyId) {
			const facet = db.table('clientFacets').find((r) => r.tenantId === tenantId && r.partyId === partyId);
			const role = db
				.table('partyRoles')
				.find((r) => r.tenantId === tenantId && r.partyId === partyId && r.role === 'client');
			if (
				!party ||
				party.archived ||
				(!role && !facet) ||
				!(repeat ? canPlanNeed : canPlanVisit)(facet?.status ?? role?.status)
			)
				throw mockError(ctx, 'validation', repeat ? 'error.ws.client_need_inactive' : 'error.ws.client_not_plannable');
		}
		return { tenantId, actorId, zone, party };
	}
	function day(date: string) {
		const { tenantId } = access();
		const plans = [...new Set([startOfWeek(date), startOfWeek(shiftDate(date, 1))])].map((start) =>
			demoWeek(db, tenantId, start),
		);
		const rows = db.table('appointments').filter((r) => r.tenantId === tenantId);
		return tourDay(date, plans, [...rows, ...bookings.blockedSlots(tenantId, rows)]);
	}
	return {
		ensureWeek: (anchor) =>
			db.request(() => fillDemoWeek(db, ctx, bookings, access(), anchor), ['appointments', 'notifications', 'audit']),
		slots: (date) => db.request(() => day(date)),
		place: (cmd) =>
			db.request(() => {
				const { tenantId, actorId, zone } = access();
				const visit = db
					.table('appointments')
					.find((v) => v.id === cmd.expected.visitId && v.tenantId === tenantId && v.kind === 'spitex');
				if (
					!visit ||
					visit.revision !== cmd.expected.revision ||
					!selectable(visit) ||
					calendarDateIn(visit.start, zone) !== cmd.date
				)
					throw conflict();
				access(visit.partyId);
				const person = db.table('memberships').find((r) => r.tenantId === tenantId && r.userId === cmd.expected.userId);
				const result = findPlacement([visit], cmd.target, cmd.expected.userId, day(cmd.date));

				if (!person || !matchesPlacement(result, cmd.expected)) throw conflict();
				const before = { ...visit };
				Object.assign(visit, {
					assigneeId: person.userId,
					preferredTimes: visit.durationOnly ? null : { start: visit.start, end: visit.end },
					start: result.start,
					end: result.end,
					revision: visit.revision + 1,
					updatedAt: new Date().toISOString(),
				});
				new MockPlanNotices(db, ctx).visitChanged(before, visit);
				appendAudit(db, {
					tenantId,
					actorId,
					action: 'appointment.updated',
					target: { id: visit.id, kind: 'appointment', label: visit.title },
				});
				return result;
			}, ['appointments', 'notifications', 'audit']),
		revise: (cmd) =>
			db.request(() => {
				const parsed = planCommand.safeParse(cmd);
				if (!parsed.success) throw mockError(ctx, 'validation', 'error.validation');
				const input = parsed.data;
				const scope = access(
					input.partyId,
					input.changes.some((c) => !c.single),
				);
				if (!scope.party || input.from < calendarDateIn(new Date().toISOString(), scope.zone))
					throw mockError(ctx, 'validation', 'error.validation');
				return reviseDemoPlan(db, ctx, input, scope, scope.party.id);
			}, ['visitNeeds', 'appointments', 'audit']),
	};
}
