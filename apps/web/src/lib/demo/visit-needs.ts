import { openVisit } from '#lib/features/spitex/visit-plan';
import { newId } from '@clinks/domain/ids';
import { visitNeedDays } from '@clinks/domain/visit-needs';
import type { Appointment } from '@clinks/domain/appointments';
import type { VisitNeed } from '@clinks/domain/care';
import { stamp, type WorkspaceCache } from '../data/database.ts';

/** Mock equivalent of the database trigger for the confirmed period. */
export function generateVisits(db: WorkspaceCache, need: VisitNeed) {
	const appointments = db.table('appointments');
	for (const day of visitNeedDays(need)) {
		appointments.push(
			stamp<Appointment>({
				id: newId(),
				tenantId: need.tenantId,
				...openVisit(need, day, need.id),
				originalDay: day,
				durationOnly: need.durationOnly,
				generatedRevision: 1,
				service: need.service ?? null,
			}),
		);
	}
}
