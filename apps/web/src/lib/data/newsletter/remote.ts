import type {
	AudienceView,
	ConsentImportResult,
	ConsentInput,
	ConsentView,
	NewsletterFormInput,
	NewsletterFormView,
} from '@clinks/contracts/newsletter';
import type { CampaignId, PartyId } from '@clinks/domain/ids';
import type { ApiRequests } from '../http.ts';
import type { NewsletterForms, NewsletterConsents, CampaignWorkflowService } from './repositories.ts';
export function remoteNewsletterForms(client: ApiRequests): NewsletterForms {
	return {
		list(): Promise<NewsletterFormView[]> {
			return client.request('GET', '/mail/newsletter-forms');
		},

		save(id: string | null, input: NewsletterFormInput): Promise<NewsletterFormView> {
			return client.request('POST', id ? `/mail/newsletter-forms/${id}` : '/mail/newsletter-forms', input);
		},

		remove(id: string): Promise<void> {
			return client.request('DELETE', `/mail/newsletter-forms/${id}`);
		},
	};
}
export function remoteNewsletterConsents(client: ApiRequests): NewsletterConsents {
	return {
		history(partyId: PartyId): Promise<ConsentView[]> {
			return client.request('GET', `/parties/${partyId}/newsletter`);
		},

		record(partyId: PartyId, input: ConsentInput): Promise<void> {
			return client.request('POST', `/parties/${partyId}/newsletter`, input);
		},

		import(input: { emails: string[]; note: string }): Promise<ConsentImportResult> {
			return client.request('POST', '/mail/newsletter-consents/import', input);
		},
	};
}
/** The steps of a campaign after editing: review, approval, sending; and who it reaches. */
export class RemoteCampaignWorkflow implements CampaignWorkflowService {
	readonly #client: ApiRequests;
	readonly #sync: () => { uploaded(): Promise<void> } | null;
	constructor(client: ApiRequests, sync: () => { uploaded(): Promise<void> } | null) {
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
