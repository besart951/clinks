import type { ConfirmedView, PublicFormView, SignUpInput, UnsubscribeView } from '@clinks/contracts/newsletter';
import type { RecipientRequests } from '../http.ts';
import type { NewsletterSignup, NewsletterUnsubscribe } from './repositories.ts';
const path = encodeURIComponent;
export function remoteNewsletterSignup(recipient: RecipientRequests): NewsletterSignup {
	return {
		form(token: string): Promise<PublicFormView> {
			return recipient.request('GET', `/newsletter/forms/${path(token)}`);
		},

		/** Resolves with the demo's confirmation link (no mail leaves the browser), or null with the API. */
		async signUp(token: string, input: SignUpInput): Promise<string | null> {
			await recipient.request('POST', `/newsletter/forms/${path(token)}`, input);
			return null;
		},

		confirm(token: string): Promise<ConfirmedView> {
			return recipient.request('POST', `/newsletter/confirm/${path(token)}`, {});
		},
	};
}
export function remoteNewsletterUnsubscribe(recipient: RecipientRequests): NewsletterUnsubscribe {
	return {
		unsubscribeView(token: string): Promise<UnsubscribeView> {
			return recipient.request('GET', `/newsletter/unsubscribe/${path(token)}`);
		},

		/** The same endpoint mail apps use for one-click unsubscribe (RFC 8058). */
		unsubscribe(token: string): Promise<void> {
			return recipient.request('POST', `/mail/unsubscribe/${path(token)}`);
		},

		reason(token: string, reason: string): Promise<void> {
			return recipient.request('POST', `/newsletter/unsubscribe/${path(token)}/reason`, { reason });
		},
	};
}
