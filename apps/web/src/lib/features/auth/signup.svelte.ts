import type { Workspace } from '../../workspace-context.ts';
import { type AuthFeedback, Submission } from './submission.svelte.ts';

type SignupContext = AuthFeedback & { readonly session: Pick<Workspace['session'], 'signUp'> };

export class SignupForm {
	#workspace: SignupContext;
	#submission: Submission;
	firstName = $state('');
	lastName = $state('');
	email = $state('');
	password = $state('');
	acceptedTerms = $state(false);
	#submitted = $state(false);

	constructor(workspace: SignupContext) {
		this.#workspace = workspace;
		this.#submission = new Submission(workspace);
	}

	get busy() {
		return this.#submission.busy;
	}

	get #missingTerms() {
		return this.#submitted && !this.acceptedTerms;
	}

	get error() {
		return this.#missingTerms ? this.#workspace.t('error.validation') : this.#submission.error;
	}

	get fields(): Record<string, string> {
		return this.#missingTerms
			? { terms: this.#workspace.t('ui.ws.auth.accept_terms_required') }
			: this.#submission.fields;
	}

	async submit() {
		this.#submitted = true;
		if (this.#missingTerms) return false;
		return this.#submission.run(() =>
			this.#workspace.session.signUp({
				firstName: this.firstName,
				lastName: this.lastName,
				email: this.email,
				password: this.password,
			}),
		);
	}
}
