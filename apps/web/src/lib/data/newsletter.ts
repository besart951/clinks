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
import type { WorkspaceApi } from './workspace-api.ts';

const path = encodeURIComponent;

/** Through the API when there is one, else the demo's stand-in. */
class Backend {
	readonly #client: ApiClient | null;
	readonly #api: () => WorkspaceApi;
	constructor(client: ApiClient | null, api: () => WorkspaceApi) {
		this.#client = client;
		this.#api = api;
	}

	/** True in the demo: no mail leaves the browser, so links are shown on the page instead. */
	get demo() {
		return this.#client === null;
	}

	call<T>(remote: (client: ApiClient) => Promise<T>, mock: (api: WorkspaceApi) => Promise<T>): Promise<T> {
		return this.#client ? remote(this.#client) : mock(this.#api());
	}
}

/** Sign-up forms (Settings › E-Mail) and their public page with double opt-in. */
export class NewsletterForms {
	readonly #backend: Backend;

	constructor(client: ApiClient | null, api: () => WorkspaceApi) {
		this.#backend = new Backend(client, api);
	}

	list(): Promise<NewsletterFormView[]> {
		return this.#backend.call(
			(client) => client.request('GET', '/mail/newsletter-forms'),
			(api) => api.newsletterForms.list(),
		);
	}

	save(id: string | null, input: NewsletterFormInput): Promise<NewsletterFormView> {
		return this.#backend.call(
			(client) => client.request('POST', id ? `/mail/newsletter-forms/${id}` : '/mail/newsletter-forms', input),
			(api) => api.newsletterForms.save(id, input),
		);
	}

	remove(id: string): Promise<void> {
		return this.#backend.call(
			(client) => client.request('DELETE', `/mail/newsletter-forms/${id}`),
			(api) => api.newsletterForms.remove(id),
		);
	}

	form(token: string): Promise<PublicFormView> {
		return this.#backend.call(
			(client) => client.request('GET', `/newsletter/forms/${path(token)}`),
			(api) => api.newsletterForms.form(token),
		);
	}

	/** Resolves with the demo's confirmation link (no mail leaves the browser), or null with the API. */
	signUp(token: string, input: SignUpInput): Promise<string | null> {
		return this.#backend.call(
			async (client) => {
				await client.request('POST', `/newsletter/forms/${path(token)}`, input);
				return null;
			},
			async (api) => {
				await api.newsletterForms.signUp(token, input);
				return api.newsletterForms.lastConfirmToken;
			},
		);
	}

	confirm(token: string): Promise<ConfirmedView> {
		return this.#backend.call(
			(client) => client.request('POST', `/newsletter/confirm/${path(token)}`, {}),
			(api) => api.newsletterForms.confirm(token),
		);
	}
}

/** A party's consent and its history, imports, and the page behind the unsubscribe link. */
export class NewsletterConsents {
	readonly #backend: Backend;

	constructor(client: ApiClient | null, api: () => WorkspaceApi) {
		this.#backend = new Backend(client, api);
	}

	history(partyId: PartyId): Promise<ConsentView[]> {
		return this.#backend.call(
			(client) => client.request('GET', `/parties/${partyId}/newsletter`),
			(api) => api.newsletterConsents.history(partyId),
		);
	}

	record(partyId: PartyId, input: ConsentInput): Promise<void> {
		return this.#backend.call(
			(client) => client.request('POST', `/parties/${partyId}/newsletter`, input),
			(api) => api.newsletterConsents.record(partyId, input),
		);
	}

	import(input: { emails: string[]; note: string }): Promise<ConsentImportResult> {
		return this.#backend.call(
			(client) => client.request('POST', '/mail/newsletter-consents/import', input),
			(api) => api.newsletterConsents.import(input),
		);
	}

	unsubscribeView(token: string): Promise<UnsubscribeView> {
		return this.#backend.call(
			(client) => client.request('GET', `/newsletter/unsubscribe/${path(token)}`),
			(api) => api.newsletterConsents.unsubscribeView(token),
		);
	}

	/** The same endpoint mail apps use for one-click unsubscribe (RFC 8058). */
	unsubscribe(token: string): Promise<void> {
		return this.#backend.call(
			(client) => client.request('POST', `/mail/unsubscribe/${path(token)}`),
			(api) => api.newsletterConsents.unsubscribe(token),
		);
	}

	reason(token: string, reason: string): Promise<void> {
		return this.#backend.call(
			(client) => client.request('POST', `/newsletter/unsubscribe/${path(token)}/reason`, { reason }),
			(api) => api.newsletterConsents.unsubscribeReason(token),
		);
	}
}

/** The steps of a campaign after editing: review, approval, sending; and who it reaches. */
export class CampaignWorkflow {
	readonly #backend: Backend;
	readonly #sync: () => { uploaded(): Promise<void> } | null;
	constructor(client: ApiClient | null, api: () => WorkspaceApi, sync: () => { uploaded(): Promise<void> } | null) {
		this.#backend = new Backend(client, api);
		this.#sync = sync;
	}

	/** True in the demo: no mail leaves the browser, so links are shown on the page instead. */
	get demo() {
		return this.#backend.demo;
	}

	audience(id: CampaignId): Promise<AudienceView> {
		return this.#backend.call(
			(client) => client.request('GET', `/mail/campaigns/${id}/audience`),
			(api) => api.campaignWorkflow.audience(id),
		);
	}

	/** The server checks the content it has: the edits saved on this device are uploaded first. */
	step(id: CampaignId, step: 'review' | 'withdraw' | 'approve' | 'test'): Promise<void> {
		return this.#backend.call(
			async (client) => {
				await this.#sync()?.uploaded();
				await client.request('POST', `/mail/campaigns/${id}/${step}`, {});
			},
			(api) => api.campaignWorkflow[step](id),
		);
	}

	/** «Planen» at `at`, or «Jetzt senden» with null. */
	schedule(id: CampaignId, at: string | null): Promise<void> {
		return this.#backend.call(
			async (client) => {
				await this.#sync()?.uploaded();
				await client.request('POST', `/mail/campaigns/${id}/schedule`, { at });
			},
			(api) => api.campaignWorkflow.schedule(id, at),
		);
	}
}
