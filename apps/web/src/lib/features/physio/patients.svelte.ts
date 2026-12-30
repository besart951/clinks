import type { Appointment } from '@clinks/domain/appointments';
import { addDays, today } from '@clinks/domain/dates';
import type { PartyId } from '@clinks/domain/ids';
import { insurerPartyOf } from '@clinks/domain/party-links';
import type { PartyReader } from '../../data/parties/directory.ts';
import { byPartyName, loadPartyViews, partyTableNames, type PartyView } from '../../data/parties/directory.ts';
import type { ListQueries } from '../../data/workspace-api.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { isPendingAppointment } from '../calendar/appointment-heading.ts';
import { rolesOf } from '../contacts/contact-roles.ts';
import {
	activePrescription,
	type PrescriptionAlert,
	type PrescriptionProgress,
	prescriptionProgress,
} from './prescriptions.ts';

type PatientsContext = PartyReader &
	Pick<Workspace, 'changes'> & {
		readonly api: ListQueries<'appointments' | 'prescriptions' | 'partyLinks'>;
	};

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

	constructor(workspace: PatientsContext) {
		this.resource = new Resource(
			workspace.changes,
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
