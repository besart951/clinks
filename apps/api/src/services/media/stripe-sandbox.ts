import Stripe from 'stripe';
import { z } from 'zod';
import { ApiError } from '../../errors.ts';
import type { CheckoutTerms, MediaPaymentGateway, PaidPeriod, PaymentSnapshot } from './payment-gateway.ts';

const invalid = () => new ApiError(400, 'error.validation');
const unavailable = () => new ApiError(502, 'error.billing.unavailable');
const id = (obj: string | { id: string } | null | undefined) => (typeof obj === 'string' ? obj : obj?.id);
const reversed = (charge: Stripe.Charge) => charge.refunded || charge.amount_refunded > 0 || charge.disputed === true;
const instant = (seconds: number) => new Date(seconds * 1000);
const signal = z.object({
	id: z.string(),
	charge: z.string().nullish(),
	parent: z.object({ subscription_details: z.object({ subscription: z.string() }).nullable() }).nullish(),
});
/** Sandbox only. No buyer name, clinical title, library, patient, exercise or tenant ID in provider metadata. */
export function stripeMediaSandbox(stripe: Stripe, secret: string): MediaPaymentGateway {
	async function paymentEvidence(account: string, intentId: string | undefined) {
		if (!intentId) return { failed: false, charge: null };
		const intent = await stripe.paymentIntents.retrieve(
			intentId,
			{ expand: ['latest_charge.balance_transaction'] },
			{ stripeAccount: account },
		);
		if (intent.livemode) throw unavailable();
		const charge = intent.latest_charge;
		return {
			failed: intent.status === 'canceled' || intent.status === 'requires_payment_method',
			charge:
				intent.status === 'succeeded' && charge && typeof charge !== 'string' && charge.paid && !charge.livemode
					? charge
					: null,
		};
	}
	async function invoicePeriod(
		account: string,
		sub: Stripe.Subscription,
		invoice: Stripe.Invoice,
		terms: CheckoutTerms,
	): Promise<PaidPeriod | null> {
		if (
			invoice.livemode ||
			invoice.status !== 'paid' ||
			invoice.currency !== 'chf' ||
			invoice.amount_paid !== terms.amountRappen
		)
			return null;
		const lines = invoice.lines.data.filter(
			(l) =>
				l.parent?.subscription_item_details?.subscription === sub.id &&
				!l.parent.subscription_item_details.proration &&
				l.amount === terms.amountRappen,
		);
		if (lines.length !== 1 || invoice.lines.has_more) return null;
		const paid = await stripe.invoicePayments.list(
			{ invoice: invoice.id, status: 'paid', limit: 2 },
			{ stripeAccount: account },
		);
		const payment = paid.data[0];
		if (paid.has_more || paid.data.length !== 1 || payment?.amount_paid !== terms.amountRappen) return null;
		const { charge } = await paymentEvidence(account, id(payment.payment.payment_intent));
		if (!charge || charge.currency !== 'chf' || charge.amount_captured !== terms.amountRappen) return null;
		const { start, end } = lines[0]!.period;
		return {
			ref: invoice.id,
			charge: charge.id,
			from: instant(start),
			until: instant(end),
			refunded: reversed(charge),
			receipt: invoice.hosted_invoice_url ?? charge.receipt_url,
		};
	}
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
		async read(terms, sessionId, now, since): Promise<PaymentSnapshot> {
			const options = { stripeAccount: terms.account };
			const session = await stripe.checkout.sessions.retrieve(sessionId, {}, options);
			if (
				session.livemode ||
				session.client_reference_id !== terms.orderId ||
				session.currency !== 'chf' ||
				session.amount_total !== terms.amountRappen ||
				session.mode !== (terms.unit === 'day' ? 'payment' : 'subscription')
			)
				throw unavailable();
			if (session.status !== 'complete')
				return { state: session.status === 'expired' ? 'expired' : 'pending', periods: [], subscription: null };
			if (terms.unit === 'day') {
				const { charge, failed } = await paymentEvidence(terms.account, id(session.payment_intent));
				if (failed) return { state: 'expired', periods: [], subscription: null };
				if (
					session.payment_status !== 'paid' ||
					!charge ||
					charge.currency !== 'chf' ||
					charge.amount_captured !== terms.amountRappen
				)
					return { state: 'pending', periods: [], subscription: null };
				const captured = charge.balance_transaction;
				if (!captured || typeof captured === 'string') return { state: 'pending', periods: [], subscription: null };
				const from = instant(captured.created),
					until = new Date(+from + terms.units * 86400000);
				return {
					state: reversed(charge) ? 'refunded' : until <= now ? 'ended' : 'active',
					subscription: null,
					periods: [
						{ ref: charge.id, charge: charge.id, from, until, refunded: reversed(charge), receipt: charge.receipt_url },
					],
				};
			}
			const subscriptionId = id(session.subscription);
			if (!subscriptionId) return { state: 'pending', periods: [], subscription: null };
			const sub = await stripe.subscriptions.retrieve(subscriptionId, {}, options);
			if (sub.livemode || sub.items.data.length !== 1 || sub.items.has_more) throw unavailable();
			const price = sub.items.data[0]!.price;
			if (
				price.currency !== 'chf' ||
				price.unit_amount !== terms.amountRappen ||
				price.recurring?.interval !== terms.unit ||
				price.recurring.interval_count !== terms.units
			)
				throw unavailable();
			const periods: PaidPeriod[] = [];
			// Include historical payments on initial and missed-event reconciliation; Stripe pagination is explicit.
			for await (const invoice of stripe.invoices.list(
				{
					subscription: sub.id,
					status: 'paid',
					limit: 100,
					...(since ? { created: { gte: Math.floor(+since / 1000) } } : {}),
				},
				options,
			)) {
				const period = await invoicePeriod(terms.account, sub, invoice, terms);
				if (period) periods.push(period);
			}
			const valid = periods.some((p) => !p.refunded && p.from <= now && p.until > now);
			const state =
				sub.status === 'canceled' || sub.status === 'incomplete_expired'
					? 'ended'
					: sub.cancel_at_period_end
						? 'ending'
						: ['past_due', 'unpaid', 'paused'].includes(sub.status)
							? 'past_due'
							: valid
								? 'active'
								: 'pending';
			return { state, periods, subscription: sub.id };
		},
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
