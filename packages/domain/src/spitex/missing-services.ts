import { spitexServices, type Appointment } from '../calendar/appointments.ts';
import { isKlvCategory, klvCategoryOf, type KlvCategory, type VisitService } from './care-services.ts';
import { startOfMonth } from '../shared/dates.ts';
import type { AppointmentId, PartyId, TenantId } from '../shared/ids.ts';
import type { ClinicalNote } from '../physio/physio.ts';
import type { CalendarDate } from '../shared/records.ts';
import { calendarDatesIn } from '../shared/zoned-day.ts';

type Visit = Pick<Appointment, 'id' | 'tenantId' | 'kind' | 'status' | 'service' | 'partyId' | 'start'>;
type Position = Pick<VisitService, 'appointmentId' | 'tenantId' | 'partyId' | 'category' | 'activity' | 'minutes'>;

type Scope = { tenantId: TenantId; month: CalendarDate; timeZone: string };
type Note = Pick<
	ClinicalNote,
	'appointmentId' | 'partyId' | 'tenantId' | 'kind' | 'date' | 'subjective' | 'objective' | 'assessment' | 'plan'
>;

function completedCareVisits<T extends Visit>(scope: Scope, visits: readonly T[]) {
	const date = calendarDatesIn(scope.timeZone);
	const missing = new Map<AppointmentId, { visit: T; partyId: PartyId; category: KlvCategory; day: CalendarDate }>();
	for (const visit of visits) {
		if (visit.tenantId !== scope.tenantId || visit.kind !== 'spitex' || visit.status !== 'done' || !visit.partyId)
			continue;
		const service = spitexServices.find((value) => value === visit.service);
		const category = service && klvCategoryOf(service);
		if (!category) continue;
		const day = date(visit.start);
		if (startOfMonth(day) === scope.month) missing.set(visit.id, { visit, partyId: visit.partyId, category, day });
	}
	return missing;
}

/** Same-day notes without a visit are a reason to check the history, never evidence of a particular visit. */
export function missingVisitReports<T extends Visit>(scope: Scope, visits: readonly T[], notes: readonly Note[]) {
	const missing = completedCareVisits(scope, visits);
	const unlinked = new Set<string>();
	for (const note of notes) {
		if (note.tenantId !== scope.tenantId || note.kind !== 'spitex') continue;
		if (![note.assessment, note.subjective, note.objective, note.plan].some((value) => value.trim())) continue;
		if (!note.appointmentId) unlinked.add(note.partyId + '/' + note.date);
		else if (missing.get(note.appointmentId)?.partyId === note.partyId) missing.delete(note.appointmentId);
	}
	return [...missing.values()]
		.sort((a, b) => a.visit.start.localeCompare(b.visit.start))
		.map((row) => ({ ...row, unclear: unlinked.has(row.partyId + '/' + row.day) }));
}

/** The plan determines whether a record is needed. Actual KLV work may differ from the planned category. */
export function missingVisitServices<T extends Visit>(
	scope: Scope,
	visits: readonly T[],
	services: readonly Position[],
) {
	const missing = completedCareVisits(scope, visits);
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
