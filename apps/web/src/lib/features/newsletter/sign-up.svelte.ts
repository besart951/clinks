import type { PublicFormView, SignUpInput } from '@clinks/contracts/newsletter';
import { ApiError } from '../../data/api-error.ts';
import type { Workspace } from '../../workspace-context.ts';

type SignUpContext = Pick<Workspace, 'fieldErrors' | 'message' | 't'> & {
	readonly newsletterForms: Pick<Workspace['newsletterForms'], 'form' | 'signUp'>;
};
/** The public sign-up page of a form: fields, then «Bitte bestätigen Sie die Mail». */
export class SignUpModel {
	form = $state.raw<PublicFormView | null>(null);
	#failure = $state.raw<unknown>(null);
	#submitted = $state(false);
	value = $state<SignUpInput>({ firstName: '', lastName: '', email: '', consent: true, website: '' });
	agreed = $state(false);
	fields = $state<{ [field: string]: string }>({});
	busy = $state(false);
	sent = $state(false);
	/** The demo sends no mail: its confirmation link is shown on the page. */
	demoLink = $state<string | null>(null);
	readonly #workspace: SignUpContext;
	readonly #token: string;

	constructor(workspace: SignUpContext, token: string) {
		this.#workspace = workspace;
		this.#token = token;
	}

	get fatal() {
		const failure = this.#failure;
		if (failure === null) return '';
		if (failure instanceof ApiError && failure.code === 'not_found') {
			return this.#workspace.t('error.ws.newsletter_form_unknown');
		}
		return this.#workspace.message(failure);
	}

	get consentError() {
		return this.#submitted && !this.agreed
			? this.#workspace.t('error.ws.newsletter_consent_required')
			: this.fields.consent;
	}

	async load() {
		try {
			this.form = await this.#workspace.newsletterForms.form(this.#token);
		} catch (error) {
			this.#failure = error;
		}
	}

	async submit() {
		if (this.busy || this.sent) return;
		this.#submitted = true;
		this.fields = {};
		if (!this.agreed) return;
		this.busy = true;
		try {
			const token = await this.#workspace.newsletterForms.signUp(this.#token, $state.snapshot(this.value));
			this.demoLink = token ? `/newsletter/confirm/${token}` : null;
			this.sent = true;
		} catch (error) {
			this.fields = this.#workspace.fieldErrors(error);
			if (Object.keys(this.fields).length === 0) {
				if (error instanceof ApiError && error.code === 'not_found') this.#failure = error;
				else this.fields = { form: this.#workspace.message(error) };
			}
		} finally {
			this.busy = false;
		}
	}
}
