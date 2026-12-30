import type { Draft } from '@clinks/contracts/repository';
import { addDays, today } from '@clinks/domain/dates';
import { type PartyId } from '@clinks/domain/ids';
import type { PhysioTariff, Prescription } from '@clinks/domain/physio';
import type { Workspace } from '../../workspace-context.ts';
import { type FormFeedback, FormSubmission } from '../../state/form-submission.svelte.ts';

type PrescriptionContext = FormFeedback & { readonly api: Pick<Workspace['api'], 'prescriptions'> };

export class PrescriptionForm {
	value = $state<Draft<Prescription>>({
		partyId: '' as PartyId,
		doctor: '',
		diagnosis: '',
		tariff: '7301',
		sessionsPrescribed: 9,
		issuedOn: today(),
		validUntil: addDays(today(), 70),
	});
	original = $state.raw<Prescription | null>(null);
	#workspace: PrescriptionContext;
	#submission: FormSubmission;

	constructor(workspace: PrescriptionContext) {
		this.#workspace = workspace;
		this.#submission = new FormSubmission(workspace);
	}

	get busy() {
		return this.#submission.busy;
	}

	get fields() {
		return this.#submission.fields;
	}

	start(partyId: PartyId, prescription: Prescription | null) {
		this.original = prescription;
		this.value = prescription
			? structuredClone($state.snapshot(prescription))
			: {
					partyId,
					doctor: '',
					diagnosis: '',
					tariff: '7301' as PhysioTariff,
					sessionsPrescribed: 9,
					issuedOn: today(),
					validUntil: addDays(today(), 70),
				};
		this.#submission.clear();
	}

	save() {
		const api = this.#workspace.api.prescriptions;
		const draft = $state.snapshot(this.value) as Draft<Prescription>;
		return this.#submission.complete(
			() => (this.original ? api.update(this.original.id, this.original.revision, draft) : api.create(draft)),
			'ui.ws.physio.prescription_saved',
		);
	}
}
