import type {
	AudienceView,
	ConfirmedView,
	ConsentImportResult,
	ConsentInput,
	ConsentView,
	NewsletterFormInput,
	NewsletterFormView,
	PublicFormView,
	SignUpInput,
	UnsubscribeView,
} from '@clinks/contracts/newsletter';
import type { CampaignId, PartyId } from '@clinks/domain/ids';
import type { ApiClient } from './api-client.ts';

const path = encodeURIComponent;

/** Sign-up forms (Settings › E-Mail) and their public page with double opt-in. */
export class RemoteNewsletterForms {
	readonly #client: ApiClient;

	constructor(client: ApiClient) {
		this.#client = client;
	}

	list(): Promise<NewsletterFormView[]> {
		return this.#client.request('GET', '/mail/newsletter-forms');
	}

	save(id: string | null, input: NewsletterFormInput): Promise<NewsletterFormView> {
		return this.#client.request('POST', id ? `/mail/newsletter-forms/${id}` : '/mail/newsletter-forms', input);
	}

	remove(id: string): Promise<void> {
		return this.#client.request('DELETE', `/mail/newsletter-forms/${id}`);
	}

	form(token: string): Promise<PublicFormView> {
		return this.#client.request('GET', `/newsletter/forms/${path(token)}`);
	}

	/** Resolves with the demo's confirmation link (no mail leaves the browser), or null with the API. */
	async signUp(token: string, input: SignUpInput): Promise<string | null> {
		await this.#client.request('POST', `/newsletter/forms/${path(token)}`, input);
		return null;
	}

	confirm(token: string): Promise<ConfirmedView> {
		return this.#client.request('POST', `/newsletter/confirm/${path(token)}`, {});
	}
}

/** A party's consent and its history, imports, and the page behind the unsubscribe link. */
export class RemoteNewsletterConsents {
	readonly #client: ApiClient;

	constructor(client: ApiClient) {
		this.#client = client;
	}

	history(partyId: PartyId): Promise<ConsentView[]> {
		return this.#client.request('GET', `/parties/${partyId}/newsletter`);
	}

	record(partyId: PartyId, input: ConsentInput): Promise<void> {
		return this.#client.request('POST', `/parties/${partyId}/newsletter`, input);
	}

	import(input: { emails: string[]; note: string }): Promise<ConsentImportResult> {
		return this.#client.request('POST', '/mail/newsletter-consents/import', input);
	}

	unsubscribeView(token: string): Promise<UnsubscribeView> {
		return this.#client.request('GET', `/newsletter/unsubscribe/${path(token)}`);
	}

	/** The same endpoint mail apps use for one-click unsubscribe (RFC 8058). */
	unsubscribe(token: string): Promise<void> {
		return this.#client.request('POST', `/mail/unsubscribe/${path(token)}`);
	}

	reason(token: string, reason: string): Promise<void> {
		return this.#client.request('POST', `/newsletter/unsubscribe/${path(token)}/reason`, { reason });
	}
}

/** The steps of a campaign after editing: review, approval, sending; and who it reaches. */
export class RemoteCampaignWorkflow {
	readonly #client: ApiClient;
	readonly #sync: () => { uploaded(): Promise<void> } | null;
	constructor(client: ApiClient, sync: () => { uploaded(): Promise<void> } | null) {
		this.#client = client;
		this.#sync = sync;
	}

	audience(id: CampaignId): Promise<AudienceView> {
		return this.#client.request('GET', `/mail/campaigns/${id}/audience`);
	}

	/** The server checks the content it has: the edits saved on this device are uploaded first. */
	async step(id: CampaignId, step: 'review' | 'withdraw' | 'approve' | 'test'): Promise<void> {
		await this.#sync()?.uploaded();
		await this.#client.request('POST', `/mail/campaigns/${id}/${step}`, {});
	}

	/** «Planen» at `at`, or «Jetzt senden» with null. */
	async schedule(id: CampaignId, at: string | null): Promise<void> {
		await this.#sync()?.uploaded();
		await this.#client.request('POST', `/mail/campaigns/${id}/schedule`, { at });
	}
}

/** The screens' view of them: the `Remote…` classes on the API, the `Mock…` classes in the demo. */
export type NewsletterFormsService = Pick<RemoteNewsletterForms, keyof RemoteNewsletterForms>;
export type NewsletterConsentsService = Pick<RemoteNewsletterConsents, keyof RemoteNewsletterConsents>;
export type CampaignWorkflowService = Pick<RemoteCampaignWorkflow, keyof RemoteCampaignWorkflow>;
