import { toCalendarDate } from '@clinks/domain/dates';
import { appointmentHeading } from '@clinks/domain/party';
import type { Appointment } from '@clinks/domain/appointments';
import type { Workspace } from '../../workspace-context.ts';

// The summary and the timeline open the same local calendar day, even around midnight.
export function appointmentPath(appointment: Pick<Appointment, 'id' | 'start'>) {
	return `/calendar?date=${toCalendarDate(appointment.start)}&appointment=${appointment.id}`;
}

export function isPendingAppointment(row: Pick<Appointment, 'status'>) {
	return row.status === 'planned' || row.status === 'confirmed';
}

type Translate = Pick<Workspace, 't'>;

/** The translated service of a treatment or visit («Grundpflege», «Erstbehandlung»), if it has one. */
export function serviceLabel(workspace: Translate, appointment: Pick<Appointment, 'kind' | 'service'>): string | null {
	if (!appointment.service) return null;
	return appointment.kind === 'physio'
		? workspace.t(`ui.ws.physio.service.${appointment.service}` as const)
		: workspace.t(`ui.ws.spitex.service.${appointment.service}` as const);
}

/** The person first, then the service: what every calendar block, agenda row and visit card shows. */
export function headingOf(
	workspace: Translate,
	appointment: Pick<Appointment, 'kind' | 'title' | 'service'>,
	displayName: string | null | undefined,
) {
	return appointmentHeading(appointment, displayName, serviceLabel(workspace, appointment));
}
