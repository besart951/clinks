import type { Draft } from '@clinks/contracts/repository';
import { today } from '@clinks/domain/dates';
import { type PartyId } from '@clinks/domain/ids';
import type { ClinicalNote } from '@clinks/domain/physio';
import type { Workspace } from '../../workspace-context.ts';
import { type FormFeedback, FormSubmission } from '../../state/form-submission.svelte.ts';

type NoteContext = FormFeedback & {
	readonly api: Pick<Workspace['api'], 'physioNotes'>;
	readonly session: Pick<Workspace['session'], 'user'>;
};

export class NoteForm {
	date = $state(today());
	subjective = $state('');
	objective = $state('');
	assessment = $state('');
	plan = $state('');
	#workspace: NoteContext;
	#submission: FormSubmission;

	constructor(workspace: NoteContext) {
		this.#workspace = workspace;
		this.#submission = new FormSubmission(workspace);
	}

	get busy() {
		return this.#submission.busy;
	}

	get fields() {
		return this.#submission.fields;
	}

	get empty() {
		return ![this.subjective, this.objective, this.assessment, this.plan].some((value) => value.trim());
	}

	async save(partyId: PartyId) {
		const ok = await this.#submission.complete(
			() =>
				this.#workspace.api.physioNotes.create({
					kind: 'physio',
					partyId,
					appointmentId: null,
					date: this.date,
					authorId: this.#workspace.session.user!.id,
					subjective: this.subjective,
					objective: this.objective,
					assessment: this.assessment,
					plan: this.plan,
				} satisfies Draft<ClinicalNote>),
			'ui.ws.physio.note_saved',
		);
		if (ok) {
			this.subjective = '';
			this.objective = '';
			this.assessment = '';
			this.plan = '';
		}
		return ok;
	}
}
