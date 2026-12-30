import type { Appointment } from '../calendar/appointments.ts';
import type { VisitNeed } from './care.ts';
import type { CalendarDate } from '../shared/records.ts';
import { visitTimes } from './tour-changes.ts';

type VisitDetails = Pick<
	VisitNeed,
	'title' | 'notes' | 'partyId' | 'durationOnly' | 'durationMinutes' | 'startTime' | 'arrivalWindow'
>;

function visitBase(details: Omit<VisitDetails, 'partyId'>, date: CalendarDate, timeZone: string) {
	return {
		title: details.title,
		kind: 'spitex' as const,
		status: 'planned' as const,
		notes: details.notes,
		location: '',
		assigneeId: null,
		...visitTimes(details, date, timeZone),
		arrivalWindow: details.arrivalWindow,
		billedInvoiceId: null,
	};
}

export function openVisit(
	details: VisitDetails,
	date: CalendarDate,
	seriesId: Appointment['seriesId'],
	timeZone: string,
) {
	return { ...visitBase(details, date, timeZone), partyId: details.partyId, seriesId, service: null };
}

/** The chosen weekday's treatment, before any user-specific assignment or edit. */
export function plannedVisit<T extends string>(
	details: Omit<VisitDetails, 'partyId'> & { service?: T | null },
	date: CalendarDate,
	timeZone: string,
) {
	return {
		...visitBase(details, date, timeZone),
		service: details.service ?? null,
		durationOnly: !!details.durationOnly,
		visitOrigin: { date, revision: 1 },
	};
}
