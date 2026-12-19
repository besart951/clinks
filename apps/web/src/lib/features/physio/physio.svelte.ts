import { isPendingAppointment } from '../calendar/appointment-heading.ts';
import { addDays, daysBetween, today } from '@clinks/domain/dates';
import type { PartyId } from '@clinks/domain/ids';
import { insurerPartyOf } from '@clinks/domain/party-links';
import type { Appointment } from '@clinks/domain/appointments';
import type { Invoice } from '@clinks/domain/invoices';
import type { ClinicalNote, Prescription } from '@clinks/domain/physio';
import type { CalendarDate } from '@clinks/domain/records';
import { byPartyName, loadPartyView, loadPartyViews, partyTableNames, type PartyView } from '../../data/parties.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';
import { rolesOf } from '../contacts/contact-roles.ts';
import { savePatientField } from './patient-fields.ts';

export type PrescriptionAlert = 'none' | 'expiring' | 'almost_used' | 'expired';

export interface PrescriptionProgress {
	prescription: Prescription;
	used: number;
	remaining: number;
	alert: PrescriptionAlert | null;
}

export function prescriptionAlertLabel(workspace: Workspace, progress: PrescriptionProgress) {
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

export interface PatientRow {
	patient: PartyView;
	/** The insurer's name, from the patient's links. */
	insurer: string;
	next: Appointment | null;
	last: Appointment | null;
	progress: PrescriptionProgress | null;
	alert: PrescriptionAlert | null;
}

/** All patients with their next appointment and prescription status. */
export class PatientsModel {
	readonly resource: Resource<PatientRow[]>;
	search = $state('');
	filter = $state<'all' | 'alerts' | 'scheduledAlerts' | 'remaining' | 'week'>('all');

	constructor(workspace: Workspace) {
		this.resource = new Resource(
			workspace.db,
			[...partyTableNames, 'partyLinks', 'appointments', 'prescriptions'],
			async () => {
				// One load serves the patients and the names of their insurers.
				const [everyone, appointments, prescriptions, links] = await Promise.all([
					loadPartyViews(workspace),
					workspace.api.appointments.list((row) => row.kind === 'physio'),
					workspace.api.prescriptions.list(),
					workspace.api.partyLinks.list((link) => link.kind === 'insurer'),
				]);
				const insurerName = (id: PartyId) => {
					const insurerId = insurerPartyOf(id, links);
					return everyone.find((view) => view.id === insurerId)?.name ?? '';
				};
				const patients = everyone.filter((view) => !view.party.archived && rolesOf(view).includes('patient'));
				const now = new Date().toISOString();
				const on = today();
				return patients.map((patient) => {
					const own = appointments
						.filter((row) => row.partyId === patient.id && row.status !== 'cancelled')
						.sort((left, right) => left.start.localeCompare(right.start));
					const active = activePrescription(prescriptions, patient.id, on);
					const progress = active ? prescriptionProgress(active, own, on) : null;
					return {
						patient,
						insurer: insurerName(patient.id),
						next: own.find((row) => row.start >= now && isPendingAppointment(row)) ?? null,
						last: [...own].reverse().find((row) => row.start < now) ?? null,
						progress,
						alert: progress
							? progress.alert
							: prescriptions.some((order) => order.partyId === patient.id && order.validUntil < on)
								? 'expired'
								: 'none',
					};
				});
			},
		);
	}

	get matchingPatients() {
		const query = this.search.trim().toLowerCase();
		return (this.resource.data ?? []).filter(
			(row) =>
				!query ||
				`${row.patient.name} ${row.insurer} ${row.patient.contactable.phone ?? ''}`.toLowerCase().includes(query),
		);
	}
	get scheduledAlerts() {
		return this.matchingPatients.filter((row) => row.alert !== null && row.next !== null);
	}
	get rows(): PatientRow[] {
		const weekEnd = addDays(today(), 7);
		const rows = this.filter === 'scheduledAlerts' ? this.scheduledAlerts : this.matchingPatients;
		return rows
			.filter((row) => {
				if (this.filter === 'remaining') return row.alert === 'almost_used';
				if (this.filter === 'alerts') return row.alert !== null;
				if (this.filter === 'week') return row.next !== null && row.next.start.slice(0, 10) <= weekEnd;
				return true;
			})
			.sort((left, right) => byPartyName(left.patient, right.patient));
	}
}

export interface PatientRecord {
	patient: PartyView;
	appointments: Appointment[];
	prescriptions: Prescription[];
	notes: ClinicalNote[];
	invoices: Invoice[];
}

/** One patient's record: prescriptions, progress notes, appointments and invoices. */
export class PatientRecordModel {
	readonly resource: Resource<PatientRecord>;
	#workspace: Workspace;

	constructor(workspace: Workspace, id: PartyId) {
		this.#workspace = workspace;
		const { api, session } = workspace;
		this.resource = new Resource(
			workspace.db,
			[...partyTableNames, 'appointments', 'prescriptions', 'notes', 'invoices'],
			async () => {
				const [patient, appointments, prescriptions, notes, invoices] = await Promise.all([
					loadPartyView(workspace, id),
					api.appointments.list((row) => row.partyId === id),
					api.prescriptions.list((row) => row.partyId === id),
					api.physioNotes.list((row) => row.partyId === id && row.kind === 'physio'),
					session.can('finance.read') && session.hasModule('finance')
						? api.invoices.list((row) => row.partyId === id)
						: Promise.resolve([]),
				]);
				return {
					patient,
					appointments: appointments.sort((left, right) => right.start.localeCompare(left.start)),
					prescriptions: prescriptions.sort((left, right) => right.issuedOn.localeCompare(left.issuedOn)),
					notes: notes.sort(
						(left, right) => right.date.localeCompare(left.date) || right.createdAt.localeCompare(left.createdAt),
					),
					invoices: invoices.sort((left, right) => right.issueDate.localeCompare(left.issueDate)),
				};
			},
		);
	}

	saveField(patient: PartyView, key: string, value: string, label: string) {
		return savePatientField(this.#workspace, patient, 'patient', { key, value, label });
	}
}
