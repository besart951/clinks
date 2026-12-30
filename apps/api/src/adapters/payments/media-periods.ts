import type Stripe from 'stripe';
import { ApiError } from '../../errors.ts';
import type {
	CheckoutTerms,
	MediaPaymentGateway,
	PaidPeriod,
	PaymentSnapshot,
} from '../../services/ports/media-payments.ts';

const unavailable = () => new ApiError(502, 'error.billing.unavailable');
const id = (obj: string | { id: string } | null | undefined) => (typeof obj === 'string' ? obj : obj?.id);
const reversed = (charge: Stripe.Charge) => charge.refunded || charge.amount_refunded > 0 || charge.disputed === true;
const instant = (seconds: number) => new Date(seconds * 1000);

function recurringState(sub: Stripe.Subscription, periods: PaidPeriod[], now: Date): PaymentSnapshot['state'] {
	if (sub.status === 'canceled' || sub.status === 'incomplete_expired') return 'ended';
	if (sub.cancel_at_period_end) return 'ending';
	if (['past_due', 'unpaid', 'paused'].includes(sub.status)) return 'past_due';
	return periods.some((p) => !p.refunded && p.from <= now && p.until > now) ? 'active' : 'pending';
}

export function paymentReader(
	stripe: Pick<Stripe, 'checkout' | 'paymentIntents' | 'subscriptions' | 'invoices' | 'invoicePayments'>,
): MediaPaymentGateway['read'] {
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

	async function pass(terms: CheckoutTerms, session: Stripe.Checkout.Session, now: Date): Promise<PaymentSnapshot> {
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
	async function subscription(
		terms: CheckoutTerms,
		session: Stripe.Checkout.Session,
		now: Date,
		since?: Date,
	): Promise<PaymentSnapshot> {
		const options = { stripeAccount: terms.account };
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

		return { state: recurringState(sub, periods, now), periods, subscription: sub.id };
	}
	return async function read(terms, sessionId, now, since): Promise<PaymentSnapshot> {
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

		return terms.unit === 'day' ? pass(terms, session, now) : subscription(terms, session, now, since);
	};
}
