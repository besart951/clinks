import { newId, type SeriesId } from '@clinks/domain/ids';
import { planDelta, visitTimes } from '@clinks/domain/tour-changes';
import { tourDay, findPlacement, selectable } from '@clinks/domain/tour-slots';
import { calendarDateIn } from '@clinks/domain/spitex-release';
import { canPlanNeed, canPlanVisit } from '@clinks/domain/client-status';
import { missingWeeklyDates, weekdayOverride } from '@clinks/domain/visit-needs';
import { rulesOn } from '@clinks/domain/visit-rules';
import { applyDemoRule } from './visit-rules.ts';
import { addDays, startOfWeek } from '@clinks/domain/dates';
import { shiftDate } from '@clinks/domain/swiss-holidays';
import { planCommand } from '@clinks/contracts/tour';
import type { Appointment } from '@clinks/domain/appointments';
import type { VisitNeed } from '@clinks/domain/care';
import type { CapacityPlan } from '@clinks/domain/spitex-capacity';
import { stamp, type WorkspaceCache } from '../data/database.ts';
import { appendAudit, type RequestContext } from '../data/repository.ts';
import type { CapacityRepository } from '../data/spitex-capacity.ts';
import type { DemoBookingStore } from './booking-state.ts';
import { allowedCaller, mockError } from './repository.ts';
import { MockPlanNotices } from './plan-notices.ts';

export function demoTour(
	db: WorkspaceCache,
	ctx: RequestContext,
	bookings: DemoBookingStore,
	week: (date: string) => CapacityPlan,
): Pick<CapacityRepository, 'slots' | 'place' | 'revise' | 'ensureWeek'> {
	const conflict = () => mockError(ctx, 'conflict', 'error.conflict');
	function access(partyId?: string | null, repeat = false) {
		const { tenantId, actorId } = allowedCaller(ctx, 'calendar.write');
		if (!ctx.can('calendar.read') || !ctx.booked('spitex') || !ctx.can('spitex.read') || !ctx.can('spitex.write'))
			throw mockError(ctx, 'forbidden', 'error.forbidden');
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
		const plans = [...new Set([startOfWeek(date), startOfWeek(shiftDate(date, 1))])].map(week);
		const rows = db.table('appointments').filter((r) => r.tenantId === tenantId);
		return tourDay(date, plans, [...rows, ...bookings.blockedSlots(tenantId, rows)]);
	}
	return {
		ensureWeek: (anchor) =>
			db.request(() => {
				const { tenantId, actorId, zone } = access();
				const start = startOfWeek(anchor),
					through = addDays(start, 6);
				const today = calendarDateIn(new Date().toISOString(), zone);
				const from = start < today ? today : start;
				const visits = db.table('appointments');
				const notices = new MockPlanNotices(db, ctx);
				let created = 0;
				for (const need of db.table('visitNeeds')) {
					if (need.tenantId !== tenantId || !need.weeklyPlan || need.retired) continue;
					const client = db.table('parties').find((p) => p.tenantId === tenantId && p.id === need.partyId);
					const facet = db.table('clientFacets').find((f) => f.tenantId === tenantId && f.partyId === need.partyId);
					const role = db
						.table('partyRoles')
						.find((r) => r.tenantId === tenantId && r.partyId === need.partyId && r.role === 'client');
					if (!client || client.archived || (!role && !facet) || !canPlanNeed(facet?.status ?? role?.status)) continue;
					const occupied = new Set(
						visits
							.filter((v) => v.tenantId === tenantId && v.seriesId === need.id)
							.flatMap((v) => [v.visitOrigin?.date ?? '', calendarDateIn(v.start, zone)]),
					);
					const dates = missingWeeklyDates(need, from, through, occupied);
					for (const date of dates) {
						const details = weekdayOverride(need, date)?.values ?? need;
						const row = stamp<Appointment>({
							id: newId(),
							tenantId,
							partyId: need.partyId,
							seriesId: need.id,
							visitOrigin: { date, revision: 1 },
							kind: 'spitex',
							location: '',
							title: details.title,
							notes: details.notes,
							service: details.service ?? null,
							durationOnly: !!details.durationOnly,
							arrivalWindow: details.arrivalWindow,
							...visitTimes(details, date, zone),
							assigneeId: null,
							billedInvoiceId: null,
							status: 'planned',
						});
						visits.push(row);
						if (need.visitRules) {
							const { edit, assignment } = rulesOn(need.visitRules, date);
							if (edit || (assignment && !row.durationOnly)) {
								const before = { ...row };
								applyDemoRule(db, bookings, row, date, edit, assignment);
								notices.visitChanged(before, row);
							}
						}
						created++;
					}
					if (dates.length)
						appendAudit(db, {
							tenantId,
							actorId,
							action: 'plan.updated',
							target: { kind: 'plan', id: need.id, label: from },
						});
				}
				return { created };
			}, ['appointments', 'notifications', 'audit']),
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
				if (
					!person ||
					!result ||
					result.start !== cmd.expected.start ||
					result.end !== cmd.expected.end ||
					result.minutes !== cmd.expected.minutes ||
					result.outside !== cmd.expected.outside
				)
					throw conflict();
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
				const { from, changes, token } = cmd;
				const { tenantId, actorId, party, zone } = access(
					cmd.partyId,
					changes.some((c) => !c.single),
				);
				if (!party || !planCommand.safeParse(cmd).success || from < calendarDateIn(new Date().toISOString(), zone))
					throw mockError(ctx, 'validation', 'error.validation');
				const needs = db.table('visitNeeds');
				for (const c of changes.filter((c) => !c.single)) {
					const stored = needs.find((r) => r.id === c.id);
					if (
						(stored?.weeklyPlan && !c.weekOnly && c.values && c.values.weeklyPlan === undefined) ||
						(stored?.revision ?? 0) !== c.revision ||
						(stored && (stored.tenantId !== tenantId || stored.partyId !== party.id || stored.retired))
					)
						throw conflict();
				}
				const rows = db.table('appointments');
				const delta = planDelta(
					changes,
					rows.filter((r) => r.tenantId === tenantId && r.partyId === party.id && r.kind === 'spitex'),
					from,
					zone,
					needs,
				);
				if (!delta || (token !== null && delta.summary.token !== token)) throw conflict();
				if (token === null) return delta.summary;
				const updatedAt = new Date().toISOString();
				for (const c of changes) {
					if (c.single || c.weekOnly) continue;
					const need = needs.find((n) => n.id === c.id);
					if (need)
						Object.assign(
							need,
							c.values ? { ...c.values, weeklyPlan: c.values.weeklyPlan ?? null } : { retired: true },
							{ updatedAt, revision: c.revision + 1 },
						);
					else if (c.values)
						needs.push(stamp<VisitNeed>({ ...c.values, tenantId, partyId: party.id, id: c.id as SeriesId }));
				}
				for (const { change, date, remove, existing } of delta.mutations) {
					const p = change.values;
					const revision = (existing?.revision ?? 0) + 1;
					const meta = {
						updatedAt,
						revision,
						visitOrigin: change.single || change.weekOnly ? (existing?.visitOrigin ?? null) : { date, revision },
						planWithdrawn: remove && !change.single && !change.weekOnly,
					};
					if (existing && remove) Object.assign(existing, meta, { status: 'cancelled' });
					else if (p) {
						const values = {
							...visitTimes(p, date, zone),
							title: p.title,
							notes: p.notes,
							arrivalWindow: p.arrivalWindow,
							preferredTimes: null,
							durationOnly: !!p.durationOnly,
							service: p.service ?? null,
							status: change.single && existing?.status === 'confirmed' ? ('confirmed' as const) : ('planned' as const),
						};
						if (existing) Object.assign(existing, values, meta);
						else
							rows.push(
								stamp<Appointment>({
									...values,
									id: newId(),
									tenantId,
									partyId: party.id,
									visitOrigin: { date, revision: 1 },
									kind: 'spitex',
									assigneeId: null,
									seriesId: change.id as SeriesId,
									location: '',
									billedInvoiceId: null,
								}),
							);
					}
				}
				appendAudit(db, {
					tenantId,
					actorId,
					action: 'plan.updated',
					target: { kind: 'plan', id: party.id, label: from },
				});
				return delta.summary;
			}, ['visitNeeds', 'appointments', 'audit']),
	};
}
