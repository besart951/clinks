import { addDays, toCalendarDate } from '@clinks/domain/dates';
import type { Appointment } from '@clinks/domain/appointments';
import type { CalendarDate } from '@clinks/domain/records';
import type { AppointmentId, PartyId, UserId } from '@clinks/domain/ids';
import { loadPartyViews, type PartyReader, type PartyView } from '../../data/parties/directory.ts';
import type { Workspace } from '../../workspace-context.ts';
import { sessionScope, type ScopedSource } from '../../data/session-scope.ts';

export interface CalendarData {
	appointments: Appointment[];
	contacts: Map<PartyId, PartyView>;
}

type CalendarSource = ScopedSource & Pick<PartyReader, 'session'>;

export async function calendarRows(
	source: CalendarSource & PartyReader & { api: { appointments: Pick<Workspace['api']['appointments'], 'list'> } },
	[from, to]: readonly [CalendarDate, CalendarDate],
	display: (appointment: Appointment) => Appointment,
): Promise<CalendarData> {
	const scope = sessionScope(source);
	if (!source.session.can('calendar.read')) return { appointments: [], contacts: new Map() };
	// Cover neighbouring UTC dates once for the whole query, including offset changes.
	const first = addDays(from, -1),
		last = addDays(to, 1);
	const [rows, contacts] = await Promise.all([
		source.api.appointments.list((row) => {
			const start = row.start.slice(0, 10);
			return start >= first && start <= last;
		}),
		source.session.can('contacts.read') ? loadPartyViews(source) : [],
	]);
	scope.check();
	const readable = source.session.can('calendar.read');
	return {
		appointments: readable ? rows.map(display) : [],
		contacts: new Map(
			readable && source.session.can('contacts.read') ? contacts.map((contact) => [contact.id, contact]) : [],
		),
	};
}

/** A link may point outside the displayed week, or finish after the user has already navigated away. */
export async function linkedAppointment(
	source: CalendarSource & { api: { appointments: Pick<Workspace['api']['appointments'], 'get'> } },
	id: string,
	cached: Appointment | null,
	signal: AbortSignal,
) {
	if (signal.aborted || !source.session.can('calendar.read') || !source.session.user || !source.session.tenantId)
		return null;
	const scope = sessionScope(source);
	const found = cached ?? (await source.api.appointments.get(id as AppointmentId).catch(() => null));
	if (
		!found ||
		found.id !== id ||
		found.tenantId !== scope.tenantId ||
		signal.aborted ||
		!scope.active() ||
		!source.session.can('calendar.read')
	)
		return null;
	return found;
}

export function appointmentDays(appointments: readonly Appointment[]) {
	const days = Map.groupBy(appointments, (row) => toCalendarDate(row.start));
	return (date: CalendarDate, assigneeId?: UserId | null) => {
		const rows = days.get(date) ?? [];
		return assigneeId === undefined ? rows : rows.filter((row) => row.assigneeId === assigneeId);
	};
}
