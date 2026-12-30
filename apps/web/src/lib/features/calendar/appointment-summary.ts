import type { Appointment } from '@clinks/domain/appointments';
import type { Workspace } from '../../workspace-context.ts';
import type { SummaryItem } from '../../state/view-types.ts';
import { href } from '../../navigation.ts';
import { appointmentPath, isPendingAppointment } from './appointment-heading.ts';

type AppointmentSummaryContext = Pick<Workspace, 't'> & {
	readonly i18n: Pick<Workspace['i18n'], 'dateTime'>;
	readonly session: Pick<Workspace['session'], 'can'>;
};

/** The file keeps its full timeline. Only pending visits count towards the next appointment. */
export function nextAppointmentSummary(
	workspace: AppointmentSummaryContext,
	upcoming: Appointment[],
): SummaryItem | null {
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
