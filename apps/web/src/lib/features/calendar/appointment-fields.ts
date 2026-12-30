import { atTime, minutesToTime, timeOfDay, toCalendarDate } from '@clinks/domain/dates';
import type { PartyId, UserId } from '@clinks/domain/ids';
import type {
	Appointment,
	AppointmentKind,
	AppointmentStatus,
	PhysioService,
	SpitexService,
} from '@clinks/domain/appointments';
import type { CalendarDate } from '@clinks/domain/records';
/** The latest end a quick duration or a moved start sets, so the appointment stays on its day. */
export const latestEnd = 23 * 60 + 55;

export interface AppointmentFields {
	title: string;
	kind: AppointmentKind;
	status: AppointmentStatus;
	partyId: PartyId | null;
	assigneeId: UserId | null;
	date: CalendarDate;
	startTime: string;
	endTime: string;
	location: string;
	notes: string;
	service: PhysioService | SpitexService | null;
	windowFrom: string;
	windowTo: string;
}

export function blankFields(): AppointmentFields {
	return {
		title: '',
		kind: 'meeting',
		status: 'planned',
		partyId: null,
		assigneeId: null,
		date: toCalendarDate(new Date()),
		startTime: '09:00',
		endTime: '09:30',
		location: '',
		notes: '',
		service: null,
		windowFrom: '',
		windowTo: '',
	};
}

export function fieldsFrom(appointment: Appointment): AppointmentFields {
	return {
		title: appointment.title,
		kind: appointment.kind,
		status: appointment.status,
		partyId: appointment.partyId,
		assigneeId: appointment.assigneeId,
		date: toCalendarDate(appointment.start),
		startTime: timeOfDay(appointment.start),
		endTime: timeOfDay(appointment.end),
		location: appointment.location,
		notes: appointment.notes,
		service: appointment.service,
		windowFrom: appointment.arrivalWindow?.from ?? '',
		windowTo: appointment.arrivalWindow?.to ?? '',
	};
}

export type AppointmentDraft = Pick<AppointmentFields, 'date' | 'startTime' | 'endTime' | 'assigneeId' | 'partyId'>;

/** A last-slot click should still propose an interval the same-day editor can save. */
export function appointmentDraft(
	date: CalendarDate,
	minutes: number,
	assigneeId: UserId | null,
	partyId: PartyId | null,
): AppointmentDraft {
	const start = Math.max(0, Math.min(minutes, latestEnd - 5));
	return {
		date,
		startTime: minutesToTime(start),
		endTime: minutesToTime(Math.min(start + 30, latestEnd)),
		assigneeId,
		partyId,
	};
}

export function windowErrors(v: AppointmentFields, withWindow: boolean, t: (key: string) => string) {
	const fields: Record<string, string> = {};
	if (withWindow) {
		if (!v.windowFrom) fields.windowFrom = t('ui.ws.calendar.missing_earliest');
		if (!v.windowTo) fields.windowTo = t('ui.ws.calendar.missing_latest');
		if (v.windowFrom && v.windowTo && v.windowTo < v.windowFrom) fields.windowTo = t('ui.ws.calendar.window_order');
	}
	return fields;
}

export function appointmentValues(original: Appointment | null, v: AppointmentFields, withWindow: boolean) {
	return {
		title: v.title,
		kind: v.kind,
		status: v.status,
		partyId: v.partyId,
		assigneeId: v.assigneeId,
		start: atTime(v.date, v.startTime || '00:00'),
		end: atTime(v.date, v.endTime || '00:00'),
		location: v.location,
		notes: v.notes,
		service: v.service,
		arrivalWindow: withWindow
			? { from: v.windowFrom, to: v.windowTo }
			: original && original.kind === v.kind && v.kind !== 'spitex'
				? original.arrivalWindow
				: null,
	};
}
