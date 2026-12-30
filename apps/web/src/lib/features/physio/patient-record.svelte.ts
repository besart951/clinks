import type { Appointment } from '@clinks/domain/appointments';
import type { PartyId } from '@clinks/domain/ids';
import type { Invoice } from '@clinks/domain/invoices';
import type { ClinicalNote, Prescription } from '@clinks/domain/physio';
import type { PartyReader } from '../../data/parties/directory.ts';
import { loadPartyView, partyTableNames, type PartyView } from '../../data/parties/directory.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import type { PatientFieldsContext } from '../contacts/care-fields.ts';
import { savePatientField } from '../contacts/care-fields.ts';

type PatientRecordContext = PartyReader &
	PatientFieldsContext &
	Pick<Workspace, 'changes'> & {
		readonly api: Pick<Workspace['api'], 'appointments' | 'prescriptions' | 'physioNotes' | 'invoices'>;
	};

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
	#workspace: PatientRecordContext;

	constructor(workspace: PatientRecordContext, id: PartyId) {
		this.#workspace = workspace;
		const { api, session } = workspace;
		this.resource = new Resource(
			workspace.changes,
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
