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

export interface NewsletterForms {
	list(): Promise<NewsletterFormView[]>;
	save(id: string | null, input: NewsletterFormInput): Promise<NewsletterFormView>;
	remove(id: string): Promise<void>;
}
export interface NewsletterSignup {
	form(token: string): Promise<PublicFormView>;
	signUp(token: string, input: SignUpInput): Promise<string | null>;
	confirm(token: string): Promise<ConfirmedView>;
}
export type NewsletterFormsService = NewsletterForms & NewsletterSignup;

export interface NewsletterConsents {
	history(partyId: PartyId): Promise<ConsentView[]>;
	record(partyId: PartyId, input: ConsentInput): Promise<void>;
	import(input: { emails: string[]; note: string }): Promise<ConsentImportResult>;
}
export interface NewsletterUnsubscribe {
	unsubscribeView(token: string): Promise<UnsubscribeView>;
	unsubscribe(token: string): Promise<void>;
	reason(token: string, reason: string): Promise<void>;
}
export type NewsletterConsentsService = NewsletterConsents & NewsletterUnsubscribe;

export interface CampaignWorkflowService {
	audience(id: CampaignId): Promise<AudienceView>;
	step(id: CampaignId, step: 'review' | 'withdraw' | 'approve' | 'test'): Promise<void>;
	schedule(id: CampaignId, at: string | null): Promise<void>;
}
