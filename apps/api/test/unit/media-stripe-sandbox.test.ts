import Stripe from 'stripe';
import { expect, it } from 'vitest';
import { stripeMediaSandbox } from '../../src/services/media/stripe-sandbox.ts';
import type { CheckoutTerms } from '../../src/services/media/payment-gateway.ts';
const terms: CheckoutTerms = {
	orderId: '01911111-1111-7111-8111-111111111111',
	account: 'acct_example',
	amountRappen: 3500,
	unit: 'day',
	units: 7,
	returnUrl: 'https://test.example/#/orders',
};
it('uses the connected merchant for every request, neutral hosted checkout and captured time for a pass', async () => {
	const capture = 1800000000,
		charge = {
			id: 'ch_sample',
			amount_captured: 3500,
			currency: 'chf',
			paid: true,
			livemode: false,
			refunded: false,
			amount_refunded: 0,
			disputed: false,
			receipt_url: 'https://pay.stripe.com/receipt/test',
			created: capture - 30000,
			balance_transaction: { created: capture },
		};
	let state = 'succeeded',
		received = false,
		wrongBinding = false;
	const stripe = new Stripe('sk_test_synthetic', {
		maxNetworkRetries: 0,
		httpClient: Stripe.createFetchHttpClient(async (input, init) => {
			const req = new Request(input, init);
			expect(req.headers.get('Stripe-Account')).toBe(terms.account);
			const path = new URL(req.url).pathname;
			let reply: unknown;
			if (req.method === 'POST') {
				expect(path).toBe('/v1/checkout/sessions');
				const values = new URLSearchParams(await req.text());
				expect(values.get('line_items[0][price_data][product_data][name]')).toBe('Digitaler Zugang');
				expect(values.get('client_reference_id')).toBe(terms.orderId);
				expect(values.get('line_items[0][price_data][unit_amount]')).toBe('3500');
				expect(req.headers.get('Idempotency-Key')).toContain(terms.orderId);
				expect([...values.keys()].some((k) => k.includes('metadata') || k.includes('email'))).toBe(false);
				received = true;
				reply = { id: 'cs_sample', url: 'https://checkout.stripe.com/test', livemode: false };
			} else if (path === '/v1/checkout/sessions/cs_sample') {
				reply = {
					id: 'cs_sample',
					livemode: false,
					client_reference_id: wrongBinding ? 'other' : terms.orderId,
					currency: 'chf',
					amount_total: 3500,
					mode: 'payment',
					status: 'complete',
					payment_status: state === 'succeeded' ? 'paid' : 'unpaid',
					payment_intent: 'pi_example',
				};
			} else {
				expect(path).toBe('/v1/payment_intents/pi_example');
				reply = { id: 'pi_example', status: state, livemode: false, latest_charge: charge };
			}
			return Response.json(reply);
		}),
	});
	const gateway = stripeMediaSandbox(stripe, 'whsec_example');
	expect((await gateway.create(terms)).session).toBe('cs_sample');
	expect(received).toBe(true);
	const snapshot = await gateway.read(terms, 'cs_sample', new Date(capture * 1000));
	expect(snapshot.state).toBe('active');
	expect(snapshot.periods[0]?.from).toEqual(new Date(capture * 1000));
	expect(snapshot.periods[0]?.until).toEqual(new Date((capture + 7 * 86400) * 1000));
	charge.amount_refunded = 50;
	expect((await gateway.read(terms, 'cs_sample', new Date(capture * 1000))).state).toBe('refunded');
	charge.amount_refunded = 0;
	charge.disputed = true;
	expect((await gateway.read(terms, 'cs_sample', new Date(capture * 1000))).state).toBe('refunded');
	charge.disputed = false;
	charge.refunded = true;
	expect((await gateway.read(terms, 'cs_sample', new Date())).state).toBe('refunded');
	state = 'requires_payment_method';
	expect((await gateway.read(terms, 'cs_sample', new Date())).state).toBe('expired');
	wrongBinding = true;
	await expect(gateway.read(terms, 'cs_sample', new Date())).rejects.toThrow('error.billing.unavailable');
});
it('binds a subscription period to the settled invoice line and charge of its merchant', async () => {
	const start = 1900000000,
		end = start + 28 * 86400;
	let refunded = false,
		invoicePaid = 3500,
		subscriptionStatus = 'active',
		ending = false;
	const list = (data: unknown[]) => ({ object: 'list', data, has_more: false, url: '/fixture' });
	const stripe = new Stripe('sk_test_synthetic', {
		maxNetworkRetries: 0,
		httpClient: Stripe.createFetchHttpClient(async (input, init) => {
			const req = new Request(input, init);
			expect(req.headers.get('Stripe-Account')).toBe(terms.account);
			const url = new URL(req.url);
			let result: unknown;
			switch (url.pathname) {
				case '/v1/checkout/sessions/cs_subscription':
					result = {
						id: 'cs_subscription',
						livemode: false,
						client_reference_id: terms.orderId,
						currency: 'chf',
						amount_total: 3500,
						status: 'complete',
						mode: 'subscription',
						subscription: 'sub_a',
					};
					break;
				case '/v1/subscriptions/sub_a':
					if (req.method === 'POST') {
						const data = new URLSearchParams(await req.text());
						expect(data.get('cancel_at_period_end')).toBe('true');
						ending = true;
					}
					result = {
						id: 'sub_a',
						livemode: false,
						status: subscriptionStatus,
						cancel_at_period_end: ending,
						items: list([
							{
								id: 'si_A',
								price: { currency: 'chf', unit_amount: 3500, recurring: { interval: 'month', interval_count: 1 } },
							},
						]),
					};
					break;
				case '/v1/invoices':
					expect(url.searchParams.get('subscription')).toBe('sub_a');
					expect(url.searchParams.get('status')).toBe('paid');
					result = list([
						{
							id: 'in_a',
							currency: 'chf',
							livemode: false,
							status: 'paid',
							amount_paid: invoicePaid,
							hosted_invoice_url: 'https://invoice.stripe.com/test',
							lines: list([
								{
									amount: 3500,
									period: { start, end },
									parent: { subscription_item_details: { subscription: 'sub_a', proration: false } },
								},
							]),
						},
					]);
					break;
				case '/v1/invoice_payments':
					expect(url.searchParams.get('invoice')).toBe('in_a');
					result = list([{ amount_paid: 3500, payment: { type: 'payment_intent', payment_intent: 'pi_a' } }]);
					break;
				case '/v1/payment_intents/pi_a':
					result = {
						id: 'pi_a',
						status: 'succeeded',
						livemode: false,
						latest_charge: {
							id: 'ch_a',
							paid: true,
							amount_captured: 3500,
							currency: 'chf',
							livemode: false,
							refunded,
						},
					};
					break;
				default:
					throw Error('Unexpected request ' + url.pathname);
			}
			return Response.json(result);
		}),
	});
	const gateway = stripeMediaSandbox(stripe, 'whsec_example');
	const input = { ...terms, unit: 'month' as const, units: 1 };
	const read = () => gateway.read(input, 'cs_subscription', new Date((start + 1) * 1000), new Date(start * 1000));
	const paid = await read();
	expect(paid.state).toBe('active');
	expect(paid.periods).toEqual([
		{
			ref: 'in_a',
			charge: 'ch_a',
			from: new Date(start * 1000),
			until: new Date(end * 1000),
			refunded: false,
			receipt: 'https://invoice.stripe.com/test',
		},
	]);
	await gateway.cancel(terms.account, 'sub_a');
	expect((await read()).state).toBe('ending');
	refunded = true;
	expect((await read()).periods[0]?.refunded).toBe(true);
	invoicePaid = 500;
	expect((await read()).periods).toEqual([]);
	subscriptionStatus = 'past_due';
	ending = false;
	expect((await read()).state).toBe('past_due');
});
