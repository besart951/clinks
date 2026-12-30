import type { PartyId, TenantId } from '@clinks/domain/ids';
import type { MailSenderView, StoredMailDomain } from '@clinks/contracts/mail';
import type { ConsentView, NewsletterFormView } from '@clinks/contracts/newsletter';
/** The demo's sender domains and senders (apps/api: mail_domains, mail_senders). */
export type MockMailDomain = StoredMailDomain & { tenantId: TenantId };
export type MockMailSender = Omit<MailSenderView, 'active'> & { tenantId: TenantId };
/** The demo's filing address per workspace (apps/api: auth.mail_inbound_addresses). */
export type MockFilingAddress = { id: string; tenantId: TenantId; address: string };
/** The demo's newsletter: forms, sign-ups waiting for their link, the consent log and blocked addresses. */
export type MockNewsletterForm = NewsletterFormView & { tenantId: TenantId };
export type MockNewsletterRequest = {
	id: string;
	tenantId: TenantId;
	formId: string;
	/** Absent only on requests saved before the wording was captured. */
	consentText?: string;
	firstName: string;
	lastName: string;
	email: string;
	/** The server keeps only a hash in auth.one_time_tokens; the demo keeps the token. */
	token: string;
	createdAt: string;
};
export type MockNewsletterConsent = ConsentView & { tenantId: TenantId; partyId: PartyId; campaignId: string | null };
