import assert from 'node:assert/strict';
import Stripe from 'stripe';
import { afterAll, afterEach, beforeAll, it, vi } from 'vitest';
import { stripeSubscriptions } from '../../src/adapters/payments/stripe-subscriptions.ts';
import { startApi, type Api } from './harness.ts';

const secret = 'local-platform-signature-fixture';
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

it('lets super administrators manage complimentary tenant entitlements and protects them from Stripe downgrades', async () => {
	const tenantAdmin = await api.administrator('homecare-admin@example.ch', 'Homecare24');
	const otherAdmin = await api.administrator('other-admin@example.ch', 'Other AG');
	const platformUser = await api.administrator('platform-owner@example.ch', 'Platform');
	const platformRecord = await api.owner
		.updateTable('users')
		.set({ globalRole: 'super_administrator' })
		.where('email', '=', 'platform-owner@example.ch')
		.returning('id')
		.executeTakeFirstOrThrow();

	// Unauthenticated and non-super-admin callers are refused on both endpoints.
	assert.equal((await api.client().call('GET', '/platform/tenants')).status, 401);
	assert.equal((await tenantAdmin.browser.call('GET', '/platform/tenants', { token: tenantAdmin.token })).status, 403);
	assert.equal(
		(
			await otherAdmin.browser.call('PATCH', `/platform/tenants/${tenantAdmin.tenantId}/entitlements`, {
				token: otherAdmin.token,
				body: { billingExempt: true },
			})
		).status,
		403,
	);
	assert.equal(
		(
			await tenantAdmin.browser.call('PATCH', `/platform/tenants/${tenantAdmin.tenantId}/entitlements`, {
				token: tenantAdmin.token,
				body: { billingExempt: true },
			})
		).status,
		403,
	);

	// Super administrator can list all tenants with integer counts.
	const listed = await platformUser.browser.call('GET', '/platform/tenants', { token: platformUser.token });
	assert.equal(listed.status, 200);
	const overviews = listed.body as {
		tenant: { id: string; name: string; billingExempt: boolean; billingNote: string };
		members: number;
		contacts: number;
		invoices: number;
	}[];
	const homecare = overviews.find((row) => row.tenant.id === tenantAdmin.tenantId);
	assert.ok(homecare);
	assert.equal(homecare.tenant.billingExempt, false);
	assert.equal(homecare.members, 1);

	// Super administrator unlocks complimentary Business access with Spitex, Planner, Finance and Mail.
	const patched = await platformUser.browser.call('PATCH', `/platform/tenants/${tenantAdmin.tenantId}/entitlements`, {
		token: platformUser.token,
		body: {
			billingExempt: true,
			billingNote: 'homecare24 GmbH – Partnerlizenz',
			plan: 'business',
			enabledModules: ['contacts', 'calendar', 'documents', 'spitex', 'planner', 'finance', 'mail'],
			trialEndsAt: null,
			featureFlags: ['command_palette'],
		},
	});
	assert.equal(patched.status, 200);
	const updated = patched.body as {
		billingExempt: boolean;
		billingNote: string;
		plan: string;
		trialEndsAt: string | null;
		enabledModules: string[];
		featureFlags: string[];
	};
	assert.equal(updated.billingExempt, true);
	assert.equal(updated.billingNote, 'homecare24 GmbH – Partnerlizenz');
	assert.equal(updated.plan, 'business');
	assert.equal(updated.trialEndsAt, null);
	assert.ok(updated.enabledModules.includes('spitex'));
	assert.deepEqual(updated.featureFlags, ['command_palette']);

	// /me reflects the new fields for the tenant admin.
	const me = await tenantAdmin.browser.call('GET', '/me', { token: tenantAdmin.token });
	assert.equal(me.status, 200);
	const meTenant = (me.body as { tenants: { id: string; billingExempt: boolean; billingNote: string }[] }).tenants.find(
		(row) => row.id === tenantAdmin.tenantId,
	);
	assert.equal(meTenant?.billingExempt, true);
	assert.equal(meTenant?.billingNote, 'homecare24 GmbH – Partnerlizenz');

	// Audit entry is recorded in the target tenant scope.
	const audits = await api.owner
		.selectFrom('audit')
		.select(['action', 'actorId', 'target'])
		.where('tenantId', '=', tenantAdmin.tenantId)
		.where('action', '=', 'platform.tenant_entitlements_updated')
		.execute();
	assert.equal(audits.length, 1);
	assert.equal(audits[0].actorId, platformRecord.id);

	// Exempt tenants cannot open Stripe checkout or billing portal.
	const checkout = await tenantAdmin.browser.call('POST', '/billing/checkout', {
		token: tenantAdmin.token,
		body: { plan: 'business', cycle: 'monthly' },
	});
	assert.equal(checkout.status, 409);
	assert.equal((checkout.body as { code: string }).code, 'error.billing.exempt');
	const portal = await tenantAdmin.browser.call('POST', '/billing/portal', { token: tenantAdmin.token });
	assert.equal(portal.status, 409);

	// A Stripe cancellation webhook must not downgrade an exempt tenant.
	const customer = 'cus_exempt_homecare';
	await api.owner
		.insertInto('billingAccounts')
		.values({ tenantId: tenantAdmin.tenantId, customerId: customer })
		.execute();
	request.mockImplementation(async (req) => {
		const { pathname } = new URL(req.url);
		if (pathname.startsWith('/v1/customers/'))
			return Response.json({ id: customer, metadata: { clinks_tenant: tenantAdmin.tenantId } });
		return Response.json({ object: 'list', data: [{ status: 'canceled', items: { data: [] } }], has_more: false });
	});
	const payload = JSON.stringify({
		id: 'evt_exempt_cancel',
		type: 'customer.subscription.deleted',
		data: { object: { customer } },
	});
	const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });
	const webhook = await api.app.request('/webhooks/stripe', {
		method: 'POST',
		body: payload,
		headers: { 'Stripe-Signature': signature },
	});
	assert.equal(webhook.status, 204);
	const after = await api.owner
		.selectFrom('tenants')
		.select(['plan', 'enabledModules', 'billingExempt'])
		.where('id', '=', tenantAdmin.tenantId)
		.executeTakeFirstOrThrow();
	assert.equal(after.billingExempt, true);
	assert.equal(after.plan, 'business');
	assert.ok(after.enabledModules.includes('spitex'));
});
