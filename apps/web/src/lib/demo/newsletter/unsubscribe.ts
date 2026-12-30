import type { UnsubscribeView } from '@clinks/contracts/newsletter';
import { type TableRequest } from '../../data/database.ts';
import type { NewsletterUnsubscribe } from '../../data/newsletter/repositories.ts';
import { type RequestContext } from '../../data/repository.ts';
import { mockError } from '../repository.ts';
import { recordConsent, suppressed } from './audience.ts';

export function demoNewsletterUnsubscribe(
	db: TableRequest,
	context: Pick<RequestContext, 'localize'>,
): NewsletterUnsubscribe {
	/** The demo's links carry the party and campaign as they are; the API's are signed. */
	function target(token: string) {
		const [original, campaignId, encoded] = token.split('.');
		let id = original;
		const seen = new Set<string>();
		while (!seen.has(id)) {
			seen.add(id);
			const merged = db.table('audit').find((row) => row.action === 'party.merged' && row.mergedId === id);
			if (!merged) break;
			id = merged.target.id;
		}
		const party = db.table('parties').find((row) => row.id === id);
		let email: string | null = null;
		try {
			if (encoded) email = atob(encoded.replaceAll('-', '+').replaceAll('_', '/'));
		} catch {
			/* Invalid demo token. */
		}
		if (!party || !email) throw mockError(context, 'not_found', 'error.ws.newsletter_link_invalid');
		const campaign =
			campaignId === 'x'
				? null
				: db.table('campaigns').find((row) => row.id === campaignId && row.tenantId === party.tenantId);
		if (campaign === undefined) throw mockError(context, 'not_found', 'error.ws.newsletter_link_invalid');
		return { party, email, campaign };
	}

	return {
		unsubscribeView(token: string): Promise<UnsubscribeView> {
			return db.request(() => {
				const { party, email } = target(token);
				const tenant = db.table('tenants').find((row) => row.id === party.tenantId)!;
				return { tenantName: tenant.name, done: suppressed(db, party.tenantId, email) };
			});
		},

		unsubscribe(token: string): Promise<void> {
			return db.request(() => {
				const { party, email, campaign } = target(token);
				if (suppressed(db, party.tenantId, email)) return;
				recordConsent(db, context, party, {
					status: 'unsubscribed',
					source: 'unsubscribe_link',
					email,
					campaignId: campaign?.id ?? null,
				});

				if (campaign) campaign.stats = { ...campaign.stats, unsubscribes: campaign.stats.unsubscribes + 1 };
			}, ['parties', 'newsletterConsents', 'campaigns']);
		},

		/** The demo keeps no reason; the API logs it. */
		reason(token: string, _reason: string): Promise<void> {
			return db.request(() => void target(token));
		},
	};
}

/** The demo's unsubscribe link for one recipient of a campaign, to try the page. */
export function demoUnsubscribeToken(partyId: string, campaignId: string | null, email: string) {
	return `${partyId}.${campaignId ?? 'x'}.${btoa(email).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')}`;
}
