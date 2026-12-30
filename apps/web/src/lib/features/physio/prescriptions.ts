import { daysBetween, today } from '@clinks/domain/dates';
import type { PartyId } from '@clinks/domain/ids';
import type { Appointment } from '@clinks/domain/appointments';
import type { Prescription } from '@clinks/domain/physio';
import type { CalendarDate } from '@clinks/domain/records';
import { type PartyView } from '../../data/parties/directory.ts';
import type { Workspace } from '../../workspace-context.ts';

export type PrescriptionAlert = 'none' | 'expiring' | 'almost_used' | 'expired';

export interface PrescriptionProgress {
	prescription: Prescription;
	used: number;
	remaining: number;
	alert: PrescriptionAlert | null;
}

export function prescriptionAlertLabel(workspace: Pick<Workspace, 't'>, progress: PrescriptionProgress) {
	if (progress.alert === 'almost_used')
		return progress.remaining === 1
			? workspace.t('ui.ws.physio.one_remaining')
			: workspace.t('ui.ws.physio.remaining', { count: progress.remaining });
	return progress.alert ? workspace.t(`ui.ws.physio.alert_${progress.alert}`) : '';
}

/** Keep the list and the record on the same prescription and session count. */
export function prescriptionProgress(
	prescription: Prescription,
	appointments: readonly Appointment[],
	on: string = today(),
): PrescriptionProgress {
	const used = appointments.filter(
		(appointment) =>
			appointment.partyId === prescription.partyId &&
			appointment.kind === 'physio' &&
			appointment.status !== 'cancelled' &&
			appointment.start.slice(0, 10) >= prescription.issuedOn &&
			appointment.start.slice(0, 10) <= on,
	).length;
	const remaining = Math.max(prescription.sessionsPrescribed - used, 0);
	return { prescription, used, remaining, alert: prescriptionAlert(prescription, remaining, on) };
}
function prescriptionAlert(prescription: Prescription, remaining: number, on: string): PrescriptionAlert | null {
	if (prescription.issuedOn > on) return null;
	if (prescription.validUntil < on) return 'expired';
	if (remaining <= 2) return 'almost_used';
	return daysBetween(on, prescription.validUntil) <= 14 ? 'expiring' : null;
}

export function activePrescription(
	prescriptions: readonly Prescription[],
	partyId: PartyId,
	on: string = today(),
): Prescription | null {
	return (
		[...prescriptions]
			.filter((row) => row.partyId === partyId && row.issuedOn <= on && row.validUntil >= on)
			.sort((left, right) => right.issuedOn.localeCompare(left.issuedOn))[0] ?? null
	);
}

/** A patient's birthday; an organisation has none. */
export function birthdayOf(patient: PartyView): CalendarDate | null {
	const { identity } = patient.aggregate;
	return identity.kind === 'person' ? identity.person.birthday : null;
}
