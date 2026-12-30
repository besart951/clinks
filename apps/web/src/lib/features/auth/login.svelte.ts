import type { Workspace } from '../../workspace-context.ts';
import { takeAuthEmail } from './email.ts';
import { type AuthFeedback, Submission } from './submission.svelte.ts';

type LoginContext = AuthFeedback & { readonly session: Pick<Workspace['session'], 'signIn'> };

export class LoginForm {
	#workspace: LoginContext;
	#submission: Submission;
	email = $state('');
	password = $state('');

	constructor(workspace: LoginContext) {
		this.#workspace = workspace;
		this.#submission = new Submission(workspace);
		this.email = takeAuthEmail(workspace);
	}

	get busy() {
		return this.#submission.busy;
	}

	get error() {
		return this.#submission.error;
	}

	get fields() {
		return this.#submission.fields;
	}

	submit() {
		return this.#submission.run(async () => {
			await this.#workspace.session.signIn(this.email, this.password);
		});
	}
}
