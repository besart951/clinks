import type { Appointment } from '@clinks/domain/appointments';
import type { Workspace } from '../../workspace-context.ts';
import { saveAndNotify, type NotificationSource } from '../notifications/after-save.ts';
import { appointmentPath } from './appointment-heading.ts';
import { appointmentValues, type AppointmentFields } from './appointment-fields.ts';

type AppointmentSubmission = NotificationSource & {
	readonly api: { appointments: Pick<Workspace['api']['appointments'], 'create' | 'update'> };
	readonly i18n: Pick<Workspace['i18n'], 'dateTime'>;
};

export function saveAppointment(
	source: AppointmentSubmission,
	original: Appointment | null,
	values: AppointmentFields,
	withWindow: boolean,
) {
	const draft = appointmentValues(original, values, withWindow);
	const { appointments } = source.api;
	return saveAndNotify(
		source,
		() =>
			original
				? appointments.update(original.id, original.revision, draft)
				: appointments.create({ ...draft, seriesId: null, billedInvoiceId: null }),
		(saved) =>
			saved.assigneeId && saved.assigneeId !== original?.assigneeId
				? {
						recipients: [saved.assigneeId],
						kind: 'appointment',
						message: {
							key: 'ui.ws.notification.appointment_assigned',
							params: { target: `${saved.title} (${source.i18n.dateTime(saved.start)})` },
						},
						href: appointmentPath(saved),
					}
				: null,
		'ui.ws.calendar.saved',
	);
}
