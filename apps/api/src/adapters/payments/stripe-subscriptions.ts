import type Stripe from 'stripe';
import { z } from 'zod';
import { planCodes } from '@clinks/domain/modules';
import { ApiError } from '../../errors.ts';
import type { PriceBook } from '../../billing-config.ts';
import type { Billing } from '../../services/ports/billing.ts';
import { openCheckout, subscriptionState, webhookSubject } from './stripe-checkout.ts';

type Options = { stripe: Stripe; secret: string; prices: PriceBook; tax: boolean };

function planOf(current: Stripe.Subscription | undefined, prices: PriceBook) {
	if (!current) return null;
	const item = current.items.data.find((item) =>
		Object.values(prices).some((pair) => Object.values(pair).includes(item.price.id)),
	);
	const plan = planCodes.find((code) => item && Object.values(prices[code]).includes(item.price.id));
	if (!item || !plan) throw new ApiError(503, 'error.billing.unavailable');
	const yearly = prices[plan].yearly === item.price.id;
	if (item.price.currency !== 'chf' || item.price.recurring?.interval !== (yearly ? 'year' : 'month'))
		throw new ApiError(503, 'error.billing.unavailable');
	return { plan, cycle: yearly ? ('yearly' as const) : ('monthly' as const) };
}

export function stripeSubscriptions({ stripe, secret, prices, tax }: Options): Billing {
	return {
		async createCustomer(tenantId) {
			const created = await stripe.customers.create(
				{ metadata: { clinks_tenant: tenantId } },
				{ idempotencyKey: 'clinks-customer-' + tenantId },
			);
			return created.id;
		},
		async portal(customer, returnUrl) {
			const session = await stripe.billingPortal.sessions.create({ customer, return_url: returnUrl });
			return { url: session.url };
		},
		async hasOpenSubscription(customer) {
			return (await subscriptionState(stripe, customer)).hasOpen;
		},
		checkout({ tenantId, customer, returnUrl, plan, cycle, seats }) {
			return openCheckout(stripe, {
				customer,
				tenantId,
				returnUrl,
				price: prices[plan][cycle],
				priceIds: Object.values(prices).flatMap((pair) => Object.values(pair)),
				seats,
				tax,
			});
		},
		async event(raw, signature) {
			let event: Stripe.Event;
			try {
				event = stripe.webhooks.constructEvent(raw, signature, secret);
			} catch {
				throw new ApiError(400, 'error.validation');
			}
			const subject = webhookSubject(event);
			if (!subject || typeof subject.customer !== 'string') return null;
			const customer = await stripe.customers.retrieve(subject.customer);
			if (customer.deleted) return null;
			const tenant = z.uuid().safeParse(customer.metadata.clinks_tenant);
			if (!tenant.success || ('reference' in subject && subject.reference !== tenant.data)) return null;
			return { id: event.id, tenantId: tenant.data, customer: customer.id };
		},
		async read(customer) {
			const { current, inGrace, status } = await subscriptionState(stripe, customer);
			return { current: planOf(current, prices), inGrace, status };
		},
	};
}
