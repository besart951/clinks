import { defaultAppointmentMail } from '@clinks/domain/appointment-mail';
import type { TenantId } from '@clinks/domain/ids';
import type { AppointmentMailGateway } from '../../data/mail/settings.ts';
import type { Administration } from './administration.ts';

export function demoAppointmentSettings({ db, run, missing }: Administration): AppointmentMailGateway {
	function tenant(id: TenantId) {
		const result = db.table('tenants').find((row) => row.id === id);
		if (!result) throw missing();
		return result;
	}
	return {
		appointmentMail: () => run((id) => ({ ...defaultAppointmentMail, ...tenant(id).appointmentMail })),
		saveAppointmentMail(input) {
			const fields = { ...input };
			return run(
				(id) => {
					tenant(id).appointmentMail = fields;
				},
				['tenants'],
			);
		},
	};
}
