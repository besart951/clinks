import type { Workspace } from '../../workspace-context.ts';
import { takeAuthEmail } from './email.ts';
import { type AuthFeedback, Submission } from './submission.svelte.ts';

abstract class CodeEntry {
	protected readonly submission: Submission;
	#code = $state('');
	#edited = $state(false);

	constructor(workspace: AuthFeedback) {
		this.submission = new Submission(workspace);
	}

	get code() {
		return this.#code;
	}

	set code(value: string) {
		if (this.#code === value) return;
		this.#code = value;
		this.#edited = true;
	}

	// A rejection, including one that arrived late, only applies to the submitted code.
	get #staleCodeError() {
		return this.#edited && this.submission.serverCode === 'error.ws.invalid_code';
	}

	get busy() {
		return this.submission.busy;
	}

	get error() {
		return this.#staleCodeError ? '' : this.submission.error;
	}

	get fields(): Record<string, string> {
		return this.#staleCodeError ? {} : this.submission.fields;
	}

	protected submitCode(confirm: (code: string) => Promise<void>) {
		this.#edited = false;
		return this.submission.run(() => confirm(this.code));
	}
}

export class CodeForm extends CodeEntry {
	#confirm: (code: string) => Promise<void>;

	constructor(workspace: AuthFeedback, confirm: (code: string) => Promise<void>) {
		super(workspace);
		this.#confirm = confirm;
	}

	submit() {
		return this.submitCode(this.#confirm);
	}
}

type PasswordResetContext = AuthFeedback & {
	readonly auth: Pick<Workspace['auth'], 'requestPasswordReset' | 'resetPassword'>;
};
export class PasswordResetForm extends CodeEntry {
	#workspace: PasswordResetContext;
	step = $state<'request' | 'sent' | 'reset' | 'done'>('request');
	email = $state('');
	password = $state('');
	/** Opened from the mail link: the token is known, only the new password is missing. */
	fromLink = $state(false);

	constructor(workspace: PasswordResetContext, linkToken: string | null = null) {
		super(workspace);
		this.#workspace = workspace;
		if (!linkToken) this.email = takeAuthEmail(workspace);
		if (linkToken) {
			this.code = linkToken;
			this.fromLink = true;
			this.step = 'reset';
		}
	}

	get invalidLink() {
		return this.fromLink && this.submission.serverCode === 'error.reset_link_invalid';
	}

	request() {
		return this.submission.run(async () => {
			await this.#workspace.auth.requestPasswordReset(this.email);
			this.step = 'sent';
		});
	}

	reset() {
		return this.submitCode(async (token) => {
			await this.#workspace.auth.resetPassword({ email: this.email, token, password: this.password });
			this.code = '';
			this.password = '';
			this.step = 'done';
		});
	}
}
