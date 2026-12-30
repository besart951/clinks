import { rulesOn } from '@clinks/domain/visit-rules';
import { applyDemoRule } from './visit-rules.ts';
import type { DemoBookingStore } from '../booking/state.ts';
import type { MockPlanNotices } from './plan-notices.ts';
import { plannedVisit } from '@clinks/domain/open-visit';
import { newId } from '@clinks/domain/ids';
import { visitNeedDays } from '@clinks/domain/visit-needs';
import type { Appointment } from '@clinks/domain/appointments';
import type { VisitNeed } from '@clinks/domain/care';
import { stamp, type TableReader } from '../../data/database.ts';

/** Mock equivalent of the database trigger for the confirmed period. */
export function generateVisits(db: TableReader, need: VisitNeed, bookings?: DemoBookingStore, plan?: MockPlanNotices) {
	const appointments = db.table('appointments');
	const zone = db.table('tenants').find((t) => t.id === need.tenantId)!.timeZone;
	for (const day of visitNeedDays(need)) {
		const row = stamp<Appointment>({
			id: newId(),
			tenantId: need.tenantId,
			partyId: need.partyId,
			seriesId: need.id,
			...plannedVisit(need, day, zone),
		});
		if (need.visitRules) {
			const { edit, assignment } = rulesOn(need.visitRules, day);
			if (edit || (assignment && !row.durationOnly)) applyDemoRule(db, bookings, row, day, edit, assignment);
		}
		appointments.push(row);
		if (row.assigneeId) plan?.visitChanged(null, row);
	}
}
