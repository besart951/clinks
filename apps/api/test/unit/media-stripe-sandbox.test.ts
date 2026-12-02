import Stripe from 'stripe';
import { expect, it } from 'vitest';
import { stripeMediaSandbox } from '../../src/services/media-stripe-sandbox.ts';
import type { CheckoutTerms } from '../../src/services/media-payment-gateway.ts';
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
	charge.refunded = true;
	expect((await gateway.read(terms, 'cs_sample', new Date())).state).toBe('refunded');
	state = 'requires_payment_method';
	expect((await gateway.read(terms, 'cs_sample', new Date())).state).toBe('expired');
	wrongBinding = true;
	await expect(gateway.read(terms, 'cs_sample', new Date())).rejects.toThrow('error.billing.unavailable');
});
