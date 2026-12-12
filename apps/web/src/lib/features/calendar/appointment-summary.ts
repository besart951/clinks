import type { Appointment } from '@clinks/domain/appointments';
import type { Workspace } from '../../workspace.svelte.ts';
import type { SummaryItem } from '../../components/common/RecordSummary.svelte';
import { href } from '../../navigation.ts';
import { appointmentPath, isPendingAppointment } from './appointment-heading.ts';

/** The file keeps its full timeline. Only pending visits count towards the next appointment. */
export function nextAppointmentSummary(workspace: Workspace, upcoming: Appointment[]): SummaryItem | null {
	const pending = upcoming.filter(isPendingAppointment);
	const next = pending[0];
	if (!next) return null;
	return {
		label: workspace.t('ui.ws.record.next_appointment'),
		href: workspace.session.can('calendar.read') ? href(appointmentPath(next)) : undefined,
		value: workspace.i18n.dateTime(next.start),
		detail: pending.length > 1 ? workspace.t('ui.ws.record.more_planned', { count: pending.length - 1 }) : undefined,
	};
}
