import type Stripe from 'stripe';
import { ApiError } from '../../errors.ts';

export function webhookSubject(event: Stripe.Event) {
	switch (event.type) {
		case 'checkout.session.completed':
		case 'checkout.session.async_payment_succeeded':
		case 'checkout.session.async_payment_failed': {
			const session = event.data.object;
			if (session.mode !== 'subscription' || !session.client_reference_id) return;
			if (event.type === 'checkout.session.completed' && session.payment_status === 'unpaid') return;
			return { customer: session.customer, reference: session.client_reference_id };
		}
		case 'invoice.paid':
		case 'invoice.payment_failed':
			return { customer: event.data.object.customer };
		default:
			if (event.type.startsWith('customer.subscription.') && 'customer' in event.data.object)
				return { customer: event.data.object.customer };
	}
}

/** Stripe lists newest first. A recent cancellation can hide a still active subscription on a later page. */
export async function subscriptionState(stripe: Stripe, customer: string) {
	let latest: Stripe.Subscription.Status | undefined;
	let hasOpen = false;
	let inGrace = false;
	for await (const sub of stripe.subscriptions.list({ customer, status: 'all', limit: 100 })) {
		latest ??= sub.status;
		if (sub.status === 'active' || sub.status === 'trialing')
			return { current: sub, hasOpen: true, inGrace: false, status: sub.status };
		if (sub.status === 'past_due') inGrace = true;
		if (sub.status !== 'canceled' && sub.status !== 'incomplete_expired') hasOpen = true;
	}
	return { current: undefined, hasOpen, inGrace, status: inGrace ? 'past_due' : (latest ?? 'new') };
}

type Checkout = {
	customer: string;
	tenantId: string;
	returnUrl: string;
	price: string;
	priceIds: string[];
	seats: number;
	tax: boolean;
};

function matches(session: Stripe.Checkout.Session, order: Checkout) {
	const item = session.line_items?.data[0];
	return (
		session.url &&
		session.currency === 'chf' &&
		session.metadata?.price === order.price &&
		session.automatic_tax.enabled === order.tax &&
		session.success_url === order.returnUrl &&
		session.cancel_url === order.returnUrl &&
		!session.line_items?.has_more &&
		session.line_items?.data.length === 1 &&
		item?.price?.id === order.price &&
		item.quantity === order.seats
	);
}

/** The caller holds the billing account lock. Collect before expiring so pagination cannot skip a session. */
export async function openCheckout(stripe: Stripe, order: Checkout) {
	const { customer, tenantId, returnUrl, price, seats, tax } = order;
	const obsolete: string[] = [];
	let url: string | null = null;
	for await (const session of stripe.checkout.sessions.list({
		customer,
		status: 'open',
		limit: 100,
		expand: ['data.line_items'],
	})) {
		if (session.mode !== 'subscription' || session.client_reference_id !== tenantId) continue;
		// Older CLinks sessions only have the price. Leave other integrations' orders untouched.
		const { clinks_checkout: source, price: previous } = session.metadata ?? {};
		if (source ? source !== 'seats' : !previous || !order.priceIds.includes(previous)) continue;
		if (!url && matches(session, order)) url = session.url;
		else obsolete.push(session.id);
	}
	for (const id of obsolete) await stripe.checkout.sessions.expire(id);
	if (url) return { url };
	const checkout = await stripe.checkout.sessions.create({
		mode: 'subscription',
		integration_identifier: 'clinks_seats_pvqtfjsn',
		currency: 'chf',
		customer,
		client_reference_id: tenantId,
		metadata: { price, clinks_checkout: 'seats' },
		line_items: [{ price, quantity: seats }],
		automatic_tax: { enabled: tax },
		billing_address_collection: 'required',
		customer_update: { address: 'auto' },
		success_url: returnUrl,
		cancel_url: returnUrl,
	});
	if (!checkout.url) throw new ApiError(502, 'error.billing.unavailable');
	return { url: checkout.url };
}
