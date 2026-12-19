import { spitexServices, type Appointment } from './appointments.ts';
import { isKlvCategory, klvCategoryOf, type KlvCategory, type VisitService } from './care-services.ts';
import { startOfMonth } from './dates.ts';
import type { AppointmentId, PartyId, TenantId } from './ids.ts';
import type { CalendarDate } from './records.ts';
import { calendarDatesIn } from './spitex-release.ts';

type Visit = Pick<Appointment, 'id' | 'tenantId' | 'kind' | 'status' | 'service' | 'partyId' | 'start'>;
type Position = Pick<VisitService, 'appointmentId' | 'tenantId' | 'partyId' | 'category' | 'activity' | 'minutes'>;

/** The plan determines whether a record is needed. Actual KLV work may differ from the planned category. */
export function missingVisitServices<T extends Visit>(
	scope: { tenantId: TenantId; month: CalendarDate; timeZone: string },
	visits: readonly T[],
	services: readonly Position[],
) {
	const date = calendarDatesIn(scope.timeZone);
	const missing = new Map<AppointmentId, { visit: T; partyId: PartyId; category: KlvCategory }>();
	for (const visit of visits) {
		if (visit.tenantId !== scope.tenantId || visit.kind !== 'spitex' || visit.status !== 'done' || !visit.partyId)
			continue;
		const service = spitexServices.find((value) => value === visit.service);
		const category = service && klvCategoryOf(service);
		if (category && startOfMonth(date(visit.start)) === scope.month)
			missing.set(visit.id, { visit, partyId: visit.partyId, category });
	}
	for (const line of services) {
		if (line.tenantId !== scope.tenantId || missing.get(line.appointmentId)?.partyId !== line.partyId) continue;
		const activity = line.activity.trim();
		if (
			isKlvCategory(line.category) &&
			activity.length > 0 &&
			activity.length <= 200 &&
			Number.isInteger(line.minutes) &&
			line.minutes >= 1 &&
			line.minutes <= 600
		)
			missing.delete(line.appointmentId);
	}
	return [...missing.values()].sort((a, b) => a.visit.start.localeCompare(b.visit.start));
}
