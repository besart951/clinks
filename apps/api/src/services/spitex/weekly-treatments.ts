import { inScope, type Tx } from '@clinks/db/scope';
import { canPlanNeed } from '@clinks/domain/client-status';
import { addDays } from '@clinks/domain/dates';
import { plannedVisit } from '@clinks/domain/open-visit';
import { visitWeek } from '@clinks/domain/spitex-release';
import { missingWeeklyDates, projectedEnd, weekdayOverride } from '@clinks/domain/visit-needs';
import { calendarDatesIn, zonedDays } from '@clinks/domain/zoned-day';
import { uuid } from '../../crypto.ts';
import { audit } from '../audit.ts';
import type { Services, WithConfig } from '../context.ts';
import type { PlanningScope } from '../permissions.ts';
import { changeWindow, recordPlanNotices } from './plan-notices.ts';
import { extendVisitRules } from './visit-occurrences.ts';

type Dependencies = Pick<Services, 'db' | 'now'> & WithConfig<'WEB_ORIGIN'>;

/** Serialize against plan edits and other workers on the series, not the calendar day.
 * A moved, cancelled or already assigned appointment still owns its original date. */
export async function fillWeeklyPlans(
	tx: Tx,
	services: Dependencies,
	scope: PlanningScope,
	zone: string,
	from: string,
	through: string,
) {
	const { tenantId } = scope;
	const needs = await tx
		.selectFrom('spitex_visit_needs as n')
		.innerJoin('parties as p', (j) => j.onRef('p.id', '=', 'n.partyId').onRef('p.tenantId', '=', 'n.tenantId'))
		.leftJoin('client_facets as f', (j) => j.onRef('f.partyId', '=', 'p.id').onRef('f.tenantId', '=', 'p.tenantId'))
		.leftJoin('party_roles as r', (j) =>
			j.onRef('r.partyId', '=', 'p.id').onRef('r.tenantId', '=', 'p.tenantId').on('r.role', '=', 'client'),
		)
		.selectAll('n')
		.select(['f.status as facetStatus', 'r.status as roleStatus', 'f.partyId as facet', 'r.partyId as clientRole'])
		.where('n.tenantId', '=', tenantId)
		.where('p.archived', '=', false)
		.where('n.weeklyPlan', 'is not', null)
		.where('n.retired', '=', false)
		.where('n.startsOn', '<=', through)
		.orderBy('n.id')
		.forUpdate('n')
		.execute();
	const local = calendarDatesIn(zone);
	let created = 0;
	for (const need of needs) {
		if (!(need.facet || need.clientRole) || !canPlanNeed(need.facetStatus ?? need.roleStatus)) continue;
		const until = need.weeklyPlan?.until;
		if (until && until < from) continue;
		const rows = await tx
			.selectFrom('appointments')
			.select(['visitOrigin', 'startsAt'])
			.where('tenantId', '=', tenantId)
			.where('seriesId', '=', need.id)
			.where('kind', '=', 'spitex')
			.execute();
		const occupied = new Set(rows.flatMap((r) => [r.visitOrigin?.date ?? '', local(r.startsAt.toISOString())]));
		const dates = missingWeeklyDates(need, from, through, occupied);
		if (!dates.length) continue;
		const inserted = await tx
			.insertInto('appointments')
			.values(
				dates.map((date) => {
					const details = weekdayOverride(need, date)?.values ?? need;
					const { start, end, ...visit } = plannedVisit(details, date, zone);
					return {
						...visit,
						id: uuid(),
						tenantId,
						seriesId: need.id,
						partyId: need.partyId,
						startsAt: new Date(start),
						endsAt: new Date(end),
					};
				}),
			)
			.returningAll()
			.execute();
		const visits = await extendVisitRules(tx, { ...scope, services }, need.id, inserted);
		for (const visit of visits) {
			if (!visit.assigneeId) continue;
			const weekStart = visitWeek(visit.startsAt.toISOString(), zone);
			const released = await tx
				.selectFrom('spitex_week_releases')
				.select('id')
				.where('tenantId', '=', tenantId)
				.where('weekStart', '=', weekStart)
				.executeTakeFirst();
			if (released)
				await recordPlanNotices(tx, services, scope, [
					{ event: 'changed', weekStart, userId: visit.assigneeId, once: changeWindow(services.now()) },
				]);
		}
		created += visits.length;
		await audit(
			tx,
			{
				tenantId,
				actorId: scope.userId,
				action: 'plan.updated',
				target: need.id,
				meta: { from, through, created: visits.length },
			},
			null,
		);
	}
	return created;
}

/** Only tenant ids and due times cross the tenant boundary. Retry failed tenants on the next pass. */
export async function checkWeeklyPlans(services: Dependencies) {
	const { db } = services,
		now = services.now();
	const queue = await db.selectFrom('auth.weeklyPlanQueue').select('tenantId').where('checkAfter', '<=', now).execute();
	let created = 0;
	const errors: unknown[] = [];
	for (const { tenantId } of queue) {
		const scope = { tenantId, userId: null };
		try {
			created += await inScope(db, scope, async (tx) => {
				const job = await tx
					.selectFrom('auth.weeklyPlanQueue')
					.select('tenantId')
					.where('tenantId', '=', tenantId)
					.where('checkAfter', '<=', now)
					.forUpdate()
					.skipLocked()
					.executeTakeFirst();
				if (!job) return 0;
				const tenant = await tx
					.selectFrom('tenants')
					.select(['timeZone', 'enabledModules'])
					.where('id', '=', tenantId)
					.executeTakeFirstOrThrow();
				const zone = tenant.timeZone,
					today = calendarDatesIn(zone)(now.toISOString());
				const n = tenant.enabledModules.includes('spitex')
					? await fillWeeklyPlans(tx, services, scope, zone, today, projectedEnd(today, null))
					: 0;
				const checkAfter = new Date(zonedDays(zone)(addDays(today, 1)).boundary(0, true));
				await tx.updateTable('auth.weeklyPlanQueue').set({ checkAfter }).where('tenantId', '=', tenantId).execute();
				return n;
			});
		} catch (error) {
			errors.push(error);
		}
	}
	if (errors.length) throw new AggregateError(errors, 'Weekly plan extension failed');
	return created;
}
