import { sql } from 'kysely';
import type { Tx } from '@clinks/db/scope';
import type { DropCommand, PlanCommand } from '@clinks/contracts/tour';
import { tourDay, findPlacement, selectable } from '@clinks/domain/tour-slots';
import { planDelta, visitTimes } from '@clinks/domain/tour-changes';
import { calendarDateIn, visitWeek } from '@clinks/domain/spitex-release';
import { canPlanNeed, canPlanVisit } from '@clinks/domain/client-status';
import { shiftDate } from '@clinks/domain/swiss-holidays';
import { addDays, startOfWeek } from '@clinks/domain/dates';
import { zonedDays } from '@clinks/domain/zoned-day';
import type { AppointmentId } from '@clinks/domain/ids';
import { uuid } from '../crypto.ts';
import { ApiError } from '../errors.ts';
import type { AccessClaims } from '../tokens.ts';
import { audit } from './audit.ts';
import type { Caller, Services } from './context.ts';
import { requirePermission, withPermission, type MemberScope } from './permissions.ts';
import { eligibleTeam } from './spitex-reserve.ts';
import { capacityStaff, projectWeek } from './spitex-capacity.ts';
import { fillWeeklyPlans } from './weekly-treatments.ts';
import { reserveStaff } from './staff-lock.ts';
import { changeWindow, recordPlanNotices } from './plan-notices.ts';

function planning<T>(
	services: Services,
	claims: AccessClaims,
	run: (tx: Tx, scope: MemberScope, zone: string) => Promise<T>,
) {
	return withPermission(services.db, claims, 'spitex.write', async (tx, scope) => {
		for (const permission of ['calendar.read', 'calendar.write', 'spitex.read'] as const)
			await requirePermission(tx, scope.tenantId, scope.userId, permission);
		const { timeZone } = await tx
			.selectFrom('tenants')
			.select('timeZone')
			.where('id', '=', scope.tenantId)
			.executeTakeFirstOrThrow();
		return run(tx, scope, timeZone);
	});
}

async function slots(tx: Tx, scope: MemberScope, timeZone: string, date: string, now: Date, only?: string) {
	const { tenantId } = scope;
	const staff = await capacityStaff(
		tx,
		scope,
		(await eligibleTeam(tx, tenantId)).filter((id) => !only || only === id),
	);
	const plans = [];
	for (const weekStart of new Set([startOfWeek(date), startOfWeek(shiftDate(date, 1))])) {
		plans.push({ weekStart, timeZone, people: await projectWeek(tx, scope, weekStart, staff) });
	}
	const local = zonedDays(timeZone);
	const first = new Date(local(date).boundary(0, false)),
		last = new Date(local(shiftDate(date, 2)).boundary(0, false));
	const booked = await tx
		.selectFrom('appointments')
		.select(['startsAt', 'endsAt', 'status', 'assigneeId'])
		.where('tenantId', '=', tenantId)
		.where('status', '!=', 'cancelled')
		.where('assigneeId', 'is not', null)
		.where('startsAt', '<', last)
		.where('endsAt', '>', first)
		.execute();
	const held = await tx
		.selectFrom('auth.bookingSlotReservations')
		.select(['effectiveStart', 'effectiveEnd', 'assigneeId'])
		.where('tenantId', '=', tenantId)
		.where('releasedAt', 'is', null)
		.where((eb) => eb.or([eb('expiresAt', 'is', null), eb('expiresAt', '>', now)]))
		.where('effectiveStart', '<', last)
		.where('effectiveEnd', '>', first)
		.execute();
	return tourDay(date, plans, [
		...booked.map((r) => ({ ...r, start: r.startsAt.toISOString(), end: r.endsAt.toISOString() })),
		...held.map((r) => ({
			assigneeId: r.assigneeId,
			start: r.effectiveStart.toISOString(),
			end: r.effectiveEnd.toISOString(),
			status: 'planned',
		})),
	]);
}
export function tourSlots(services: Services, claims: AccessClaims, date: string) {
	return planning(services, claims, (tx, scope, zone) => slots(tx, scope, zone, date, services.now()));
}
const conflict = () => new ApiError(409, 'error.conflict');
async function checkClient(tx: Tx, partyId: string, repeat: boolean) {
	const party = await tx.selectFrom('parties').select('archived').where('id', '=', partyId).executeTakeFirst();
	const facet = await tx.selectFrom('client_facets').select('status').where('partyId', '=', partyId).executeTakeFirst();
	const role = await tx
		.selectFrom('party_roles')
		.select('status')
		.where('partyId', '=', partyId)
		.where('role', '=', 'client')
		.executeTakeFirst();
	const status = facet?.status ?? role?.status;
	if (!party || party.archived || (!role && !facet) || !(repeat ? canPlanNeed : canPlanVisit)(status))
		throw new ApiError(400, repeat ? 'error.ws.client_need_inactive' : 'error.ws.client_not_plannable');
}
export function assignTour(services: Services, claims: AccessClaims, cmd: DropCommand, caller: Caller) {
	return planning(services, claims, async (tx, scope, zone) => {
		const { tenantId } = scope;
		const { visitId, userId, revision } = cmd.expected;
		const row = await tx
			.selectFrom('appointments')
			.selectAll()
			.where('id', '=', visitId)
			.where('tenantId', '=', tenantId)
			.where('kind', '=', 'spitex')
			.forUpdate()
			.executeTakeFirst();
		if (
			!row ||
			row.revision !== revision ||
			!selectable(row) ||
			calendarDateIn(row.startsAt.toISOString(), zone) !== cmd.date
		)
			throw conflict();
		if (row.partyId) await checkClient(tx, row.partyId, false);
		await reserveStaff(tx, tenantId, [userId]);
		const now = services.now();
		const day = await slots(tx, scope, zone, cmd.date, now, userId);
		const result = findPlacement(
			[
				{
					id: visitId as AppointmentId,
					start: row.startsAt.toISOString(),
					end: row.endsAt.toISOString(),
					revision,
					arrivalWindow: row.arrivalWindow,
				},
			],
			cmd.target,
			userId,
			day,
		);
		if (
			!result ||
			result.start !== cmd.expected.start ||
			result.end !== cmd.expected.end ||
			result.minutes !== cmd.expected.minutes ||
			result.outside !== cmd.expected.outside
		)
			throw conflict();
		await tx
			.updateTable('appointments')
			.set({
				assigneeId: userId,
				startsAt: result.start,
				endsAt: result.end,
				preferredTimes: row.durationOnly ? null : { start: row.startsAt.toISOString(), end: row.endsAt.toISOString() },
				revision: revision + 1,
				updatedAt: now,
			})
			.where('id', '=', visitId)
			.execute();
		if (row.published)
			await recordPlanNotices(tx, services, scope, [
				{ userId, weekStart: visitWeek(result.start, zone), event: 'changed', once: changeWindow(now) },
			]);
		await audit(
			tx,
			{ actorId: scope.userId, tenantId, target: visitId, action: 'appointment.updated', meta: { userId } },
			caller,
		);
		return result;
	});
}

export function ensureTourWeek(services: Services, claims: AccessClaims, date: string) {
	return planning(services, claims, async (tx, scope, zone) => {
		const today = calendarDateIn(services.now().toISOString(), zone);
		const start = startOfWeek(date);
		const end = addDays(start, 6);
		if (end < today) return { created: 0 };
		return { created: await fillWeeklyPlans(tx, services, scope, zone, start < today ? today : start, end) };
	});
}

export function revisePlan(services: Services, claims: AccessClaims, cmd: PlanCommand, caller: Caller) {
	return planning(services, claims, async (tx, scope, zone) => {
		const { tenantId } = scope;
		const { partyId, changes, from } = cmd;
		const now = services.now();
		if (from < calendarDateIn(now.toISOString(), zone)) throw new ApiError(400, 'error.validation');
		await checkClient(
			tx,
			partyId,
			changes.some((c) => !c.single),
		);
		const ids = changes.map((c) => c.id);
		const needs = await tx
			.selectFrom('spitex_visit_needs')
			.selectAll()
			.where('tenantId', '=', tenantId)
			.where('id', 'in', ids)
			.orderBy('id')
			.forUpdate()
			.execute();
		for (const c of changes.filter((c) => !c.single)) {
			const stored = needs.find((r) => r.id === c.id);
			if (
				(stored?.weeklyPlan && !c.weekOnly && c.values && c.values.weeklyPlan === undefined) ||
				(stored?.revision ?? 0) !== c.revision ||
				(stored && (stored.partyId !== partyId || stored.retired))
			)
				throw conflict();
		}
		const visits = await tx
			.selectFrom('appointments')
			.selectAll()
			.where('tenantId', '=', tenantId)
			.where('partyId', '=', partyId)
			.where('kind', '=', 'spitex')
			.where((e) => e.or([e('seriesId', 'in', ids), e('id', 'in', ids)]))
			.orderBy('id')
			.forUpdate()
			.execute();
		const delta = planDelta(
			changes,
			visits.map((v) => ({ ...v, start: v.startsAt.toISOString(), end: v.endsAt.toISOString() })),
			from,
			zone,
			needs,
		);
		if (!delta || (cmd.token !== null && cmd.token !== delta.summary.token)) throw conflict();
		if (cmd.token === null) return delta.summary;
		await sql`select set_config('clinks.tour_edit','on',true)`.execute(tx);
		for (const { id, revision, values, single, weekOnly, effectiveFrom } of changes) {
			if (!single && !weekOnly) {
				if (values) {
					const fields = {
						...values,
						weeklyPlan: values.weeklyPlan ? JSON.stringify(values.weeklyPlan) : null,
						durationOnly: !!values.durationOnly,
						weekdays: JSON.stringify(values.weekdays),
					};
					if (revision)
						await tx
							.updateTable('spitex_visit_needs')
							.set({ ...fields, revision: revision + 1, updatedAt: now })
							.where('id', '=', id)
							.execute();
					else
						await tx
							.insertInto('spitex_visit_needs')
							.values({ ...fields, partyId, tenantId, id })
							.execute();
				} else
					await tx
						.updateTable('spitex_visit_needs')
						.set({ retired: true, revision: revision + 1, updatedAt: now })
						.where('id', '=', id)
						.execute();
			}
			await audit(
				tx,
				{
					tenantId,
					actorId: scope.userId,
					target: id,
					action: single ? 'appointment.updated' : 'plan.updated',
					meta: { from: effectiveFrom ?? from, revision },
				},
				caller,
			);
		}
		if (changes.some((c) => c.values?.weeklyPlan)) {
			await tx
				.insertInto('auth.weeklyPlanQueue')
				.values({ tenantId, checkAfter: now })
				.onConflict((oc) => oc.column('tenantId').doNothing())
				.execute();
		}
		const inserts = [];
		for (const { existing, change, date, remove } of delta.mutations) {
			const p = change.values;
			const revision = (existing?.revision ?? 0) + 1;
			const visitOrigin = change.single || change.weekOnly ? (existing?.visitOrigin ?? null) : { date, revision };
			if (remove && existing) {
				await tx
					.updateTable('appointments')
					.set({
						status: 'cancelled',
						planWithdrawn: !change.single && !change.weekOnly,
						revision,
						visitOrigin,
						updatedAt: now,
					})
					.where('id', '=', existing.id)
					.execute();
			} else if (p) {
				const times = visitTimes(p, date, zone);
				const fields = {
					title: p.title,
					notes: p.notes,
					service: p.service,
					arrivalWindow: p.arrivalWindow,
					preferredTimes: null,
					durationOnly: !!p.durationOnly,
					startsAt: times.start,
					endsAt: times.end,
					visitOrigin,
					revision,
					status: change.single && existing?.status === 'confirmed' ? 'confirmed' : 'planned',
					planWithdrawn: false,
				};
				if (existing)
					await tx
						.updateTable('appointments')
						.set({ ...fields, updatedAt: now })
						.where('id', '=', existing.id)
						.execute();
				else
					inserts.push({
						...fields,
						id: uuid(),
						tenantId,
						partyId,
						seriesId: change.id,
						kind: 'spitex',
						assigneeId: null,
						billedInvoiceId: null,
					});
			}
		}
		for (let i = 0; i < inserts.length; i += 250)
			await tx
				.insertInto('appointments')
				.values(inserts.slice(i, i + 250))
				.execute();
		return delta.summary;
	});
}
