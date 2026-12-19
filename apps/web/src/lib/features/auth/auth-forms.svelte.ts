import { ApiError } from '../../data/api-error.ts';
import type { Session } from '../../session/session.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';

/** Where a person lands after signing in, based on their session. */
export function landingPath(session: Session): string {
	if (session.status === 'two_factor') return '/two-factor';
	if (session.status === 'verify_email') return '/verify-email';
	if (session.status !== 'authenticated') return '/login';
	if (session.isSuperAdministrator && !session.tenantId) return '/admin';
	if (!session.tenantId) return '/onboarding';
	return '/dashboard';
}

// Re-render only known account errors when the language changes. Keep other server messages intact.
export function authMessage(workspace: Workspace, failure: unknown): string {
	if (failure instanceof ApiError) {
		const key = failure.serverCode;
		switch (key) {
			case 'error.invalid_credentials':
			case 'error.invitation_expired':
			case 'error.invitation_invalid':
			case 'error.ws.invalid_code':
			case 'error.reset_link_invalid':
			case 'error.unauthorized':
			case 'error.rate_limited':
				return workspace.t(key);
		}
	}
	return workspace.message(failure);
}

/** The sending state each sign-in form owns: whether it is busy, the error and the errors per field. */
class Submission {
	busy = $state(false);
	#workspace: Workspace;
	#result = $state.raw<{ failure?: unknown }>({});
	serverCode = $derived(this.#result.failure instanceof ApiError ? this.#result.failure.serverCode : undefined);
	error = $derived.by(() => ('failure' in this.#result ? authMessage(this.#workspace, this.#result.failure) : ''));
	fields = $derived.by((): Record<string, string> => {
		const fields = 'failure' in this.#result ? this.#workspace.fieldErrors(this.#result.failure) : {};
		return this.serverCode === 'error.ws.invalid_code' && fields.code ? { ...fields, code: this.error } : fields;
	});

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
	}

	/** Refuses before anything is sent, e.g. terms that were not accepted. */
	refuse(error: string, fields: { [field: string]: string }) {
		this.error = error;
		this.fields = fields;
	}

	clearCodeError() {
		if (this.serverCode === 'error.ws.invalid_code') this.#result = {};
	}

	async run(action: () => Promise<void>, report?: (failure: unknown) => boolean): Promise<boolean> {
		this.busy = true;
		this.#result = {};
		try {
			await action();
			return true;
		} catch (error) {
			if (!report || report(error)) this.#result = { failure: error };
			return false;
		} finally {
			this.busy = false;
		}
	}
}

// One navigation within the same tab. Never put the address in a URL or persistent storage.
const pendingEmail = new WeakMap<Workspace, string>();
export function passAuthEmail(workspace: Workspace, address: string) {
	pendingEmail.set(workspace, address.trim());
}
function takeAuthEmail(workspace: Workspace) {
	const address = pendingEmail.get(workspace) ?? '';
	pendingEmail.delete(workspace);
	return address;
}

export class LoginForm {
	#workspace: Workspace;
	#submission: Submission;
	email = $state('');
	password = $state('');

	constructor(workspace: Workspace) {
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

export class SignupForm {
	#workspace: Workspace;
	#submission: Submission;
	firstName = $state('');
	lastName = $state('');
	email = $state('');
	password = $state('');
	acceptedTerms = $state(false);

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
		this.#submission = new Submission(workspace);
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

	async submit() {
		if (!this.acceptedTerms) {
			this.#submission.refuse(this.#workspace.t('error.validation'), {
				terms: this.#workspace.t('ui.ws.auth.accept_terms_required'),
			});
			return false;
		}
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

abstract class CodeEntry {
	protected readonly submission: Submission;
	#code = $state('');

	constructor(workspace: Workspace) {
		this.submission = new Submission(workspace);
	}

	get code() {
		return this.#code;
	}

	set code(value: string) {
		if (this.#code === value) return;
		this.#code = value;
		this.submission.clearCodeError();
	}

	get busy() {
		return this.submission.busy;
	}

	get error() {
		return this.submission.error;
	}

	get fields() {
		return this.submission.fields;
	}

	protected submitCode(confirm: (code: string) => Promise<void>) {
		const sent = this.code;
		// Keep unrelated server errors, but never announce an old rejection for a replacement code.
		return this.submission.run(
			() => confirm(sent),
			(error) => sent === this.code || !(error instanceof ApiError && error.serverCode === 'error.ws.invalid_code'),
		);
	}
}

export class CodeForm extends CodeEntry {
	#confirm: (code: string) => Promise<void>;

	constructor(workspace: Workspace, confirm: (code: string) => Promise<void>) {
		super(workspace);
		this.#confirm = confirm;
	}

	submit() {
		return this.submitCode(this.#confirm);
	}
}

export class PasswordResetForm extends CodeEntry {
	#workspace: Workspace;
	step = $state<'request' | 'sent' | 'reset' | 'done'>('request');
	email = $state('');
	password = $state('');
	/** Opened from the mail link: the token is known, only the new password is missing. */
	fromLink = $state(false);

	constructor(workspace: Workspace, linkToken: string | null = null) {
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
