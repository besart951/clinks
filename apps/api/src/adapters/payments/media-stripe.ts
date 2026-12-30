import { paymentReader } from './media-periods.ts';
import Stripe from 'stripe';
import { z } from 'zod';
import { ApiError } from '../../errors.ts';
import type { MediaPaymentGateway } from '../../services/ports/media-payments.ts';

const invalid = () => new ApiError(400, 'error.validation');
const unavailable = () => new ApiError(502, 'error.billing.unavailable');
const signal = z.object({
	id: z.string(),
	charge: z.string().nullish(),
	parent: z.object({ subscription_details: z.object({ subscription: z.string() }).nullable() }).nullish(),
});
/** Sandbox only. No buyer name, clinical title, library, patient, exercise or tenant ID in provider metadata. */
export function stripeMediaSandbox(stripe: Stripe, secret: string): MediaPaymentGateway {
	return {
		async create(terms) {
			const result = await stripe.checkout.sessions.create(
				{
					mode: terms.unit === 'day' ? 'payment' : 'subscription',
					client_reference_id: terms.orderId,
					integration_identifier: 'clinks_media_ksvmbrty',
					line_items: [
						{
							price_data: {
								currency: 'chf',
								unit_amount: terms.amountRappen,
								product_data: { name: 'Digitaler Zugang' },
								...(terms.unit === 'day' ? {} : { recurring: { interval: terms.unit, interval_count: terms.units } }),
							},
							quantity: 1,
						},
					],
					success_url: terms.returnUrl,
					cancel_url: terms.returnUrl,
					// Stripe keeps a page open 24 h by default; close it with the order. Stripe needs at least 30 minutes.
					...(terms.expiresAt
						? { expires_at: Math.floor(Math.max(+terms.expiresAt, Date.now() + 31 * 60000) / 1000) }
						: {}),
				},
				{ stripeAccount: terms.account, idempotencyKey: 'media-checkout-' + terms.orderId },
			);
			if (result.livemode || !result.url) throw unavailable();
			return { session: result.id, url: result.url };
		},
		read: paymentReader(stripe),
		async cancel(account, subscription) {
			await stripe.subscriptions.update(
				subscription,
				{ cancel_at_period_end: true },
				{ stripeAccount: account, idempotencyKey: 'media-cancel-' + subscription },
			);
		},
		event(raw, signature) {
			let event: Stripe.Event;
			try {
				event = stripe.webhooks.constructEvent(raw, signature, secret);
			} catch {
				throw invalid();
			}
			if (
				event.livemode ||
				!event.account ||
				!['checkout.session.', 'invoice.', 'charge.', 'refund.', 'customer.subscription.'].some((s) =>
					event.type.startsWith(s),
				)
			)
				return null;
			const obj = signal.safeParse(event.data.object);
			if (!obj.success) return null;
			return {
				id: event.id,
				account: event.account,
				ref: obj.data.parent?.subscription_details?.subscription ?? obj.data.charge ?? obj.data.id,
			};
		},
	};
}

export function loadMediaPayments(env: NodeJS.ProcessEnv) {
	if (env.NODE_ENV === 'production' || !env.MEDIA_STRIPE_SANDBOX_KEY) return undefined;
	const key = z
		.string()
		.regex(/^(rk|sk)_test_[a-zA-Z0-9]+$/)
		.parse(env.MEDIA_STRIPE_SANDBOX_KEY);
	const secret = z
		.string()
		.regex(/^whsec_[a-zA-Z0-9]+$/)
		.parse(env.MEDIA_STRIPE_SANDBOX_WEBHOOK);
	return stripeMediaSandbox(new Stripe(key, { timeout: 10000, maxNetworkRetries: 1 }), secret);
}
