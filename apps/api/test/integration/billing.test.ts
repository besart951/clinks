import { stripeSubscriptions } from '../../src/adapters/payments/stripe-subscriptions.ts';
import assert from 'node:assert/strict';
import Stripe from 'stripe';
import { afterAll, afterEach, beforeAll, describe, it, vi } from 'vitest';
import { startApi, type Api } from './harness.ts';

describe('Stripe tenant subscriptions', () => {
	const secret = 'local-signature-fixture';
	const request = vi.fn<(req: Request) => Promise<Response>>();
	const stripe = new Stripe('sk_test_offline_fixture', {
		maxNetworkRetries: 0,
		httpClient: Stripe.createFetchHttpClient((input, init) => request(new Request(input, init))),
	});
	const prices = {
		starter: { monthly: 'price_sm', yearly: 'price_sy' },
		team: { monthly: 'price_tm', yearly: 'price_ty' },
		business: { monthly: 'price_bm', yearly: 'price_by' },
	};
	let api: Api;
	beforeAll(async () => {
		api = await startApi(stripeSubscriptions({ stripe, secret, prices, tax: false }));
	});
	afterEach(() => request.mockReset());
	afterAll(async () => {
		await api?.stop();
	});
	const page = (data: unknown[], has_more = false) => Response.json({ object: 'list', data, has_more });
	async function signedSubscription(label: string) {
		const owner = await api.administrator(label + '@example.ch', label);
		const { tenantId } = owner;
		const customer = 'cus_' + label;
		const subscription = {
			status: 'incomplete',
			items: { data: [{ price: { id: prices.team.yearly, currency: 'chf', recurring: { interval: 'year' } } }] },
		};
		request.mockImplementation(async (req) => {
			const { pathname, searchParams } = new URL(req.url);
			if (pathname.startsWith('/v1/customers/'))
				return Response.json({ id: pathname.split('/').at(-1), metadata: { clinks_tenant: tenantId } });
			assert.equal(pathname, '/v1/subscriptions');
			assert.equal(searchParams.get('customer'), customer);
			return page([subscription]);
		});
		await api.owner.insertInto('billingAccounts').values({ tenantId, customerId: customer }).execute();
		const tenant = () =>
			api.owner.selectFrom('tenants').selectAll().where('id', '=', tenantId).executeTakeFirstOrThrow();
		const status = async () =>
			(
				await api.owner
					.selectFrom('billingAccounts')
					.select('status')
					.where('tenantId', '=', tenantId)
					.executeTakeFirstOrThrow()
			).status;
		const events = async () =>
			(await api.owner.selectFrom('billingEvents').select('id').where('tenantId', '=', tenantId).execute()).length;
		const deliver = async (id: string, type: string, fields: Record<string, unknown> = {}, tamper = false) => {
			const payload = JSON.stringify({
				id: 'evt_' + label + '_' + id,
				type,
				data: { object: { customer, ...fields } },
			});
			const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });
			return (
				await api.app.request('/webhooks/stripe', {
					method: 'POST',
					body: tamper ? payload + ' ' : payload,
					headers: { 'Stripe-Signature': signature },
				})
			).status;
		};
		return { tenantId, tenant, status, events, subscription, deliver };
	}
	it('checks the signature and the local tenant binding before applying subscription changes exactly once', async () => {
		const { tenant, events, subscription, deliver } = await signedSubscription('binding');
		const type = 'customer.subscription.updated';
		const trial = await tenant();
		assert.ok(trial.trialEndsAt);
		assert.equal(await deliver('incomplete', type), 204);
		assert.deepEqual(await tenant(), trial);
		subscription.status = 'active';
		assert.equal(await deliver('signed', type, {}, true), 400);
		assert.equal(await deliver('wrong', type, { customer: 'cus_unbound' }), 204);
		assert.equal(await deliver('other', 'invoice.created'), 204);
		assert.equal(await events(), 1);
		assert.deepEqual(await tenant(), trial);
		assert.deepEqual(await Promise.all([deliver('signed', type), deliver('signed', type)]), [204, 204]);
		assert.equal(await events(), 2);
		const updated = await tenant();
		assert.equal(updated.plan, 'team');
		assert.equal(updated.billingCycle, 'yearly');
		assert.ok(updated.enabledModules.includes('finance'));
		assert.equal(updated.trialEndsAt, null);
		subscription.status = 'canceled';
		assert.equal(await deliver('closed', 'customer.subscription.deleted'), 204);
		assert.ok(!(await tenant()).enabledModules.includes('finance'));
	});
	it('keeps access during retries and reconciles paid, duplicate and out-of-order invoices', async () => {
		const { tenant, status, subscription, deliver } = await signedSubscription('invoices');
		subscription.status = 'active';
		assert.equal(await deliver('start', 'customer.subscription.created'), 204);
		const active = await tenant();
		subscription.status = 'past_due';
		assert.equal(await deliver('retrying', 'invoice.payment_failed'), 204);
		assert.equal(await status(), 'past_due');
		assert.deepEqual(await tenant(), active);
		subscription.status = 'active';
		assert.equal(await deliver('paid', 'invoice.paid'), 204);
		assert.equal(await status(), 'active');
		const paid = await tenant();
		assert.equal(await deliver('paid', 'invoice.paid'), 204);
		assert.deepEqual(await tenant(), paid);
		assert.equal(await deliver('late', 'invoice.payment_failed'), 204);
		assert.equal(await status(), 'active');
	});
	it('ignores unrelated or unpaid checkout completions and reconciles asynchronous outcomes', async () => {
		const { tenantId, tenant, events, status, subscription, deliver } = await signedSubscription('delayed');
		const checkout = { mode: 'subscription', client_reference_id: tenantId, payment_status: 'paid' };
		const completed = 'checkout.session.completed';
		const trial = await tenant();
		subscription.status = 'active';
		assert.equal(await deliver('wrong', completed, { ...checkout, client_reference_id: 'other' }), 204);
		assert.equal(await deliver('payment', completed, { ...checkout, mode: 'payment' }), 204);
		assert.equal(await deliver('unpaid', completed, { ...checkout, payment_status: 'unpaid' }), 204);
		assert.equal(await events(), 0);
		assert.deepEqual(await tenant(), trial);
		assert.equal(await deliver('delayed', 'checkout.session.async_payment_succeeded', checkout), 204);
		assert.equal((await tenant()).plan, 'team');
		subscription.status = 'past_due';
		assert.equal(
			await deliver('failed', 'checkout.session.async_payment_failed', { ...checkout, payment_status: 'unpaid' }),
			204,
		);
		assert.equal(await status(), 'past_due');
		assert.equal(await events(), 2);
	});
	it('rolls back unknown or mismatched prices so a corrected snapshot can be retried', async () => {
		const { tenant, events, subscription, deliver, tenantId } = await signedSubscription('terms');
		const trial = await tenant();
		subscription.status = 'active';
		const price = subscription.items.data[0]!.price;
		const completed = () =>
			deliver('terms', 'checkout.session.completed', {
				mode: 'subscription',
				client_reference_id: tenantId,
				payment_status: 'paid',
			});
		price.id = 'price_unknown';
		assert.equal(await completed(), 503);
		price.id = prices.team.monthly;
		assert.equal(await completed(), 503);
		price.id = prices.team.yearly;
		price.currency = 'eur';
		assert.equal(await completed(), 503);
		assert.equal(await events(), 0);
		assert.deepEqual(await tenant(), trial);
		price.currency = 'chf';
		assert.equal(await completed(), 204);
		assert.equal(await events(), 1);
		assert.equal((await tenant()).plan, 'team');
	});
	it('counts only active seats for a new plan and keeps the customer portal available above the limit', async () => {
		const owner = await api.administrator('limit@example.ch', 'Limit');
		await api.member(owner, 'limit-two@example.ch', ['calendar.read']);
		await api.member(owner, 'limit-three@example.ch', ['calendar.read']);
		const last = await api.member(owner, 'limit-four@example.ch', ['calendar.read']);
		const { sub } = await api.tokens.verify(last.token);
		const setLast = (status: 'active' | 'inactive') =>
			api.owner
				.updateTable('memberships')
				.set({ status })
				.where('tenantId', '=', owner.tenantId)
				.where('userId', '=', sub)
				.execute();
		const open = (plan: keyof typeof prices, cycle: 'monthly' | 'yearly', locale = 'de-CH') =>
			owner.browser.call('POST', '/billing/checkout', {
				token: owner.token,
				body: { plan, cycle },
				headers: { 'Accept-Language': locale },
			});

		let subscribed = false;
		const orders: [string | null, string | null][] = [];
		request.mockImplementation(async (req) => {
			const { pathname } = new URL(req.url);
			if (pathname === '/v1/customers') return Response.json({ id: 'cus_limit' });
			if (pathname === '/v1/subscriptions') return page(subscribed ? [{ status: 'active' }] : []);
			if (pathname === '/v1/billing_portal/sessions') return Response.json({ url: 'https://portal.stripe.test/limit' });
			assert.equal(pathname, '/v1/checkout/sessions');
			if (req.method === 'GET') return page([]);
			const params = new URLSearchParams(await req.text());
			orders.push([params.get('line_items[0][price]'), params.get('line_items[0][quantity]')]);
			return Response.json({ url: 'https://checkout.stripe.test/limit' });
		});
		const first = await open('starter', 'monthly', 'en-US');
		assert.equal(first.status, 409);
		assert.equal(first.body.error.code, 'error.billing.seat_limit');
		assert.match(first.body.error.message, /active members/);
		assert.equal(request.mock.calls.length, 0);

		await setLast('inactive');
		assert.equal((await open('starter', 'monthly')).status, 200);
		assert.equal((await open('starter', 'yearly')).status, 200);
		assert.deepEqual(orders, [
			[prices.starter.monthly, '3'],
			[prices.starter.yearly, '3'],
		]);

		await setLast('active');
		request.mockClear();
		const later = await open('starter', 'yearly');
		assert.equal(later.status, 409);
		assert.equal(later.body.error.code, 'error.billing.seat_limit');
		assert.match(later.body.error.message, /aktiven Mitglieder/);
		assert.deepEqual(
			request.mock.calls.map(([req]) => new URL(req.url).pathname),
			['/v1/subscriptions'],
		);
		assert.equal((await open('team', 'monthly')).status, 200);
		assert.deepEqual(orders.at(-1), [prices.team.monthly, '4']);
		subscribed = true;
		assert.equal((await open('starter', 'monthly')).body.url, 'https://portal.stripe.test/limit');
	});
	it('serializes duplicate checkouts, updates seat counts and respects other flows and paginated subscriptions', async () => {
		const owner = await api.administrator('seats@example.ch', 'Seats');
		let customers = 0;
		let created = 0;
		let pending: Record<string, unknown> | undefined;
		let subscribed = false;
		const expired: string[] = [];
		const quantities: number[] = [];
		request.mockImplementation(async (req) => {
			const { pathname, searchParams } = new URL(req.url);
			const params = new URLSearchParams(await req.text());
			if (pathname === '/v1/customers') {
				customers++;
				await new Promise((resolve) => setTimeout(resolve, 80));
				assert.equal(params.get('metadata[clinks_tenant]'), owner.tenantId);
				assert.equal(req.headers.get('Idempotency-Key'), 'clinks-customer-' + owner.tenantId);
				return Response.json({ id: 'cus_seats' });
			}
			if (pathname === '/v1/subscriptions') {
				assert.equal(searchParams.get('customer'), 'cus_seats');
				if (!subscribed) return page([]);
				return searchParams.get('starting_after') === 'sub_ended'
					? page([{ id: 'sub_active', status: 'active' }])
					: page([{ id: 'sub_ended', status: 'canceled' }], true);
			}
			if (pathname === '/v1/billing_portal/sessions') {
				assert.equal(params.get('customer'), 'cus_seats');
				return Response.json({ url: 'https://portal.stripe.test/local' });
			}
			if (pathname.endsWith('/expire')) {
				expired.push(pathname);
				pending = undefined;
				return Response.json({});
			}
			assert.equal(pathname, '/v1/checkout/sessions');
			if (req.method === 'GET') {
				assert.equal(searchParams.get('customer'), 'cus_seats');
				assert.equal(searchParams.get('status'), 'open');
				assert.equal(searchParams.get('expand[0]'), 'data.line_items');
				if (!searchParams.has('starting_after'))
					return page(
						[
							{
								id: 'cs_external',
								mode: 'subscription',
								client_reference_id: owner.tenantId,
								metadata: { price: 'price_other' },
							},
							{
								id: 'cs_separate',
								mode: 'subscription',
								client_reference_id: owner.tenantId,
								metadata: { price: 'price_tm', clinks_checkout: 'other' },
							},
							{ id: 'cs_alien', mode: 'subscription', client_reference_id: 'other', metadata: { price: 'price_tm' } },
							{
								id: 'cs_unrelated',
								mode: 'payment',
								client_reference_id: owner.tenantId,
								metadata: { price: 'price_tm' },
							},
						],
						true,
					);
				assert.equal(searchParams.get('starting_after'), 'cs_unrelated');
				return page(pending ? [pending] : []);
			}
			const price = params.get('line_items[0][price]');
			const quantity = Number(params.get('line_items[0][quantity]'));
			quantities.push(quantity);
			assert.equal(params.get('client_reference_id'), owner.tenantId);
			assert.equal(params.get('customer'), 'cus_seats');
			assert.equal(params.get('metadata[price]'), price);
			assert.equal(params.get('metadata[clinks_checkout]'), 'seats');
			assert.equal(params.get('mode'), 'subscription');
			assert.equal(params.get('currency'), 'chf');
			pending = {
				id: 'cs_' + ++created,
				url: 'https://checkout.stripe.test/' + created,
				mode: 'subscription',
				currency: 'chf',
				client_reference_id: owner.tenantId,
				metadata: created === 1 ? { price } : { price, clinks_checkout: 'seats' },
				automatic_tax: { enabled: false },
				success_url: params.get('success_url'),
				cancel_url: params.get('cancel_url'),
				line_items: { has_more: false, data: [{ price: { id: price }, quantity }] },
			};
			return Response.json(pending);
		});
		const open = async (cycle = 'monthly') => {
			const result = await owner.browser.call('POST', '/billing/checkout', {
				token: owner.token,
				body: { plan: 'team', cycle },
			});
			assert.equal(result.status, 200, JSON.stringify(result.body));
			return result.body.url;
		};
		assert.deepEqual(await Promise.all([open(), open()]), [
			'https://checkout.stripe.test/1',
			'https://checkout.stripe.test/1',
		]);
		assert.equal(customers, 1);
		const member = await api.member(owner, 'seat-member@example.ch', ['calendar.read']);
		const previous = request.mock.calls.length;
		assert.equal(
			(
				await member.browser.call('POST', '/billing/checkout', {
					token: member.token,
					body: { plan: 'team', cycle: 'monthly' },
				})
			).status,
			403,
		);
		assert.equal(request.mock.calls.length, previous);
		assert.deepEqual(await Promise.all([open(), open()]), [
			'https://checkout.stripe.test/2',
			'https://checkout.stripe.test/2',
		]);
		assert.equal(await open('yearly'), 'https://checkout.stripe.test/3');
		subscribed = true;
		assert.equal(await open(), 'https://portal.stripe.test/local');
		assert.deepEqual(quantities, [1, 2, 2]);
		assert.deepEqual(expired, ['/v1/checkout/sessions/cs_1/expire', '/v1/checkout/sessions/cs_2/expire']);
	});
});
