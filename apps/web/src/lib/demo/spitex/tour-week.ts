import type { Appointment } from '@clinks/domain/appointments';
import { canPlanNeed } from '@clinks/domain/client-status';
import { addDays, startOfWeek } from '@clinks/domain/dates';
import type { TenantId, UserId } from '@clinks/domain/ids';
import { newId } from '@clinks/domain/ids';
import { plannedVisit } from '@clinks/domain/open-visit';
import { missingWeeklyDates, weekdayOverride } from '@clinks/domain/visit-needs';
import { rulesOn } from '@clinks/domain/visit-rules';
import { calendarDateIn } from '@clinks/domain/zoned-day';
import type { TableReader } from '../../data/database.ts';
import { stamp } from '../../data/database.ts';
import { appendAudit, type RequestContext } from '../../data/repository.ts';
import type { DemoBookingStore } from '../booking/state.ts';
import { MockPlanNotices } from './plan-notices.ts';
import { applyDemoRule } from './visit-rules.ts';

export function fillDemoWeek(
	db: TableReader,
	ctx: RequestContext,
	bookings: DemoBookingStore,
	{ tenantId, actorId, zone }: { tenantId: TenantId; actorId: UserId; zone: string },
	anchor: string,
) {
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

				...plannedVisit(details, date, zone),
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
}
