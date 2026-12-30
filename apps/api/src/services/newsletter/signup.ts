import type { ConfirmedView, PublicFormView, SignUpInput } from '@clinks/contracts/newsletter';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import { inScope, type Tx } from '@clinks/db/scope';
import { uuid } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import { enforceRateLimit } from '../../rate-limit.ts';
import { findLink, issueLink, useUp } from '../auth/one-time.ts';
import type { Caller, Services, WithConfig } from '../context.ts';
import { ipHash } from './consents.ts';
import { confirmRequest } from './confirmation.ts';
import { tenantOfFormToken } from './form-token.ts';
import { sendOptIn } from './optin-notice.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'limiter'> & WithConfig<'WEB_ORIGIN'>;

/**
 * The public side of a sign-up form, with double opt-in: the form sends a confirmation link, and only the click on it
 * adds the person (contact, labels, consent with the text they saw). Nothing about them is kept before that, except
 * the request itself, which is deleted after seven days.
 */
export class NewsletterSignUp {
	readonly #services: Dependencies;
	constructor(services: Dependencies) {
		this.#services = services;
	}

	async form(token: string, caller: Caller): Promise<PublicFormView> {
		await enforceRateLimit(this.#services.limiter, `newsletter-form:${caller.ip ?? 'unknown'}`, 60);
		return this.#inForm(token, async (tx, form, tenantId) => ({
			tenantName: await tenantName(tx, tenantId),
			title: form.title,
			intro: form.intro,
			consentText: form.consentText,
		}));
	}

	/** Always answers the same, so the form does not tell whether an address is subscribed already. */
	async signUp(token: string, input: SignUpInput, caller: Caller): Promise<void> {
		await enforceRateLimit(this.#services.limiter, `newsletter-signup:${caller.ip ?? 'unknown'}`, 10);
		if (input.website) return;
		return this.#inForm(token, async (tx, form, tenantId) => {
			const now = this.#services.now();
			const requestId = uuid();
			await tx
				.insertInto('newsletterRequests')
				.values({
					id: requestId,
					tenantId,
					formId: form.id,
					consentText: form.consentText,
					firstName: input.firstName,
					lastName: input.lastName,
					email: input.email.toLowerCase(),
					ipHash: ipHash(tenantId, caller.ip),
					createdAt: now,
				})
				.execute();
			const link = await issueLink(tx, { purpose: 'newsletter_optin', tenantId, newsletterRequestId: requestId, now });

			await sendOptIn(
				tx,
				tenantId,
				input,
				webLink(this.#services.config.WEB_ORIGIN, publicRoutes.confirmNewsletter(link.token)),
			);
		});
	}

	/** The click on the confirmation link: subscribes, gives the form's labels and records the consent. */
	async confirm(token: string, caller: Caller): Promise<ConfirmedView> {
		await enforceRateLimit(this.#services.limiter, `newsletter-confirm:${caller.ip ?? 'unknown'}`, 30);
		const now = this.#services.now();
		const link = await findLink(this.#services.db, 'newsletter_optin', token, now);
		if (!link?.tenantId || !link.newsletterRequestId) throw new ApiError(410, 'error.ws.newsletter_link_invalid');
		const { tenantId, newsletterRequestId } = link;
		return inScope(this.#services.db, { tenantId, userId: null }, async (tx) => {
			if (!(await useUp(tx, link.id, now))) throw new ApiError(410, 'error.ws.newsletter_link_invalid');
			await confirmRequest(tx, tenantId, newsletterRequestId, now, caller);
			return { tenantName: await tenantName(tx, tenantId) };
		});
	}

	async #inForm<T>(
		token: string,
		work: (
			tx: Tx,
			form: { id: string; title: string; intro: string; consentText: string },
			tenantId: string,
		) => Promise<T>,
	): Promise<T> {
		const tenantId = tenantOfFormToken(token);
		if (!tenantId) throw new ApiError(404, 'error.ws.newsletter_form_unknown');
		return inScope(this.#services.db, { tenantId, userId: null }, async (tx) => {
			const form = await tx
				.selectFrom('newsletterForms')
				.select(['id', 'title', 'intro', 'consentText'])
				.where('token', '=', token)
				.where('active', '=', true)
				.executeTakeFirst();
			if (!form) throw new ApiError(404, 'error.ws.newsletter_form_unknown');
			return work(tx, form, tenantId);
		});
	}
}

async function tenantName(tx: Tx, tenantId: string) {
	return (await tx.selectFrom('tenants').select('name').where('id', '=', tenantId).executeTakeFirstOrThrow()).name;
}
