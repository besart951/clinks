import { randomBytes } from 'node:crypto';
import Stripe from 'stripe';
import { checkPrices } from '../../src/billing-check.ts';
import { billingConfig } from '../../src/billing-config.ts';
import { describe, expect, it } from 'vitest';
import { configChecks, report, type EnvFiles } from '../../src/ops-check.ts';
import { generatePrivateJwk } from '../../src/tokens.ts';

const prices = {
	starter: { monthly: 'price_sm', yearly: 'price_sy' },
	team: { monthly: 'price_tm', yearly: 'price_ty' },
	business: { monthly: 'price_bm', yearly: 'price_by' },
};

async function valid(): Promise<EnvFiles> {
	const jwks = 'https://api.clinks.ch/.well-known/jwks.json';
	return {
		api: {
			DATABASE_URL: 'postgres://clinks_api:secret@db.intern:5432/clinks',
			WEB_ORIGIN: 'https://app.clinks.ch',
			TOKEN_ISSUER: 'https://api.clinks.ch',
			TOKEN_AUDIENCE: 'clinks',
			SIGNING_KEY: JSON.stringify(await generatePrivateJwk()),
			STORAGE_SECRET_KEY: randomBytes(32).toString('base64'),
			S3_ENDPOINT: 'https://s3.pub1.infomaniak.cloud',
			S3_BUCKET: 'clinks-dokumente',
			AWS_ACCESS_KEY_ID: 'key',
			AWS_SECRET_ACCESS_KEY: 'secret',
			SMTP_URL: 'smtps://no-reply%40clinks.ch:pw@mail.infomaniak.com:465',
			STRIPE_SECRET_KEY: 'sk_live_x',
			STRIPE_WEBHOOK_SECRET: 'whsec_x',
			STRIPE_PRICES: JSON.stringify(prices),
		},
		collab: {
			DATABASE_URL: 'postgres://clinks_api:secret@db.intern:5432/clinks',
			TOKEN_ISSUER: 'https://api.clinks.ch',
			TOKEN_AUDIENCE: 'clinks',
			JWKS_URL: jwks,
		},
		powersync: {
			PS_DATA_SOURCE_URI: 'postgres://clinks_replication:secret@db.intern:5432/clinks',
			PS_STORAGE_SOURCE_URI: 'postgres://powersync:secret@db.intern:5432/powersync_storage',
			PS_JWKS_URI: jwks,
			PS_ADMIN_TOKEN: randomBytes(32).toString('hex'),
		},
	};
}

const failed = (env: EnvFiles) =>
	configChecks(env)
		.filter((check) => check.status === 'fail')
		.map((check) => check.text);

describe('ops:check configuration', () => {
	it('passes a complete production configuration', async () => {
		const checks = configChecks(await valid());
		expect(checks.filter((check) => check.status !== 'ok')).toEqual([]);
		expect(report(checks)).toMatch(/^Technische Prüfung bestanden\. 0 Hinweis/m);
	});

	it('names what is missing or does not match', async () => {
		const env = await valid();
		env.api.STORAGE_SECRET_KEY = '';
		env.api.DATABASE_URL = 'postgres://clinks:owner@db.intern:5432/clinks';
		env.api.WEB_ORIGIN = 'http://app.clinks.ch';
		env.collab.JWKS_URL = 'https://api.clinks.ch/jwks';
		env.powersync.PS_DATA_SOURCE_URI = env.api.DATABASE_URL;
		expect(failed(env)).toEqual([
			'API würde nicht starten',
			'STORAGE_SECRET_KEY hat 32 Byte',
			'WEB_ORIGIN verwendet HTTPS',
			'API verbindet sich als clinks_api, nicht als Eigentümer',
			'JWKS_URL zeigt auf die öffentliche API',
			'Eigenes Replikations-Login',
		]);
		expect(report(configChecks(env))).toMatch(/6 Punkt\(e\) müssen behoben werden/);
	});

	it('warns about the Stripe test mode and treats empty lines as unset', async () => {
		const env = await valid();
		env.api.STRIPE_SECRET_KEY = 'sk_test_x';
		env.api.STRIPE_TAX = '';
		const checks = configChecks(env);
		expect(checks.find((check) => check.text.startsWith('Testmodus'))?.status).toBe('warn');
		expect(failed(env)).toEqual([]);
	});
});

describe('Stripe preflight', () => {
	it('allows disabled billing and recognises restricted keys in both modes', async () => {
		const { api } = await valid();
		expect(billingConfig({})).toEqual({ kind: 'disabled' });
		expect(billingConfig({ ...api, STRIPE_SECRET_KEY: 'rk_live_x' })).toMatchObject({ kind: 'enabled', live: true });
		expect(billingConfig({ ...api, STRIPE_SECRET_KEY: 'rk_test_x' })).toMatchObject({ kind: 'enabled', live: false });
	});

	it.each([
		{ STRIPE_SECRET_KEY: '' },
		{ STRIPE_SECRET_KEY: 'pk_test_unsupported' },
		{ STRIPE_WEBHOOK_SECRET: 'whsec_' },
		{ STRIPE_PRICES: 'invalid-secret-json' },
		{ STRIPE_PRICES: '{"solo":{"month":"price_1"}}' },
		{ STRIPE_PRICES: JSON.stringify({ ...prices, team: prices.business }) },
		{ STRIPE_PRICES: JSON.stringify({ ...prices, team: { ...prices.team, yearly: 'prod_wrong' } }) },
	])('rejects invalid or incomplete configuration without printing values (%#)', async (changes) => {
		const env = await valid();
		Object.assign(env.api, changes);
		expect(billingConfig(env.api).kind).toBe('invalid');
		expect(failed(env)).toEqual(['Ungültige Stripe-Konfiguration verhindert den API-Start']);
		const output = report(configChecks(env));
		for (const value of [env.api.STRIPE_SECRET_KEY, env.api.STRIPE_WEBHOOK_SECRET, env.api.STRIPE_PRICES])
			if (value) expect(output).not.toContain(value);
	});

	async function run(overrides: Record<string, unknown> = {}, denied = false) {
		const amounts: Record<string, number> = { sm: 1900, sy: 19000, tm: 3900, ty: 39000, bm: 5900, by: 59000 };
		const requests: string[] = [];
		const stripe = new Stripe('rk_test_fixture', {
			maxNetworkRetries: 0,
			httpClient: Stripe.createFetchHttpClient(async (input, init) => {
				const req = new Request(input, init);
				const url = new URL(req.url);
				requests.push(req.method + ' ' + url.pathname);
				const id = url.pathname.split('/').at(-1)!;
				const key = id.slice('price_'.length);
				if (denied && key === 'tm')
					return Response.json(
						{ error: { message: 'private-provider-error', type: 'invalid_request_error' } },
						{ status: 403 },
					);
				return Response.json({
					id,
					active: true,
					currency: 'chf',
					livemode: false,
					unit_amount: amounts[key],
					billing_scheme: 'per_unit',
					transform_quantity: null,
					product:
						url.searchParams.get('expand[0]') === 'product' ? { id: 'prod_' + key[0], active: true } : 'prod_missing',
					recurring: { interval: key.endsWith('m') ? 'month' : 'year', interval_count: 1, usage_type: 'licensed' },
					...(key === 'ty' ? overrides : {}),
				});
			}),
		});
		const checks = await checkPrices(stripe, prices, false);
		expect(requests).toEqual(Object.keys(amounts).map((id) => 'GET /v1/prices/price_' + id));
		return checks;
	}

	it('reads all six published seat prices without balance access', async () => {
		expect((await run()).every((c) => c.status === 'ok')).toBe(true);
	});

	it.each([
		{ livemode: true },
		{ active: false },
		{ currency: 'eur' },
		{ unit_amount: 3900 },
		{ billing_scheme: 'tiered' },
		{ transform_quantity: { divide_by: 2, round: 'up' } },
		{ recurring: { interval: 'year', interval_count: 2, usage_type: 'licensed' } },
		{ recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' } },
		{ recurring: { interval: 'year', interval_count: 1, usage_type: 'metered' } },
		{ product: { id: 'prod_t', active: false } },
		{ product: { id: 'prod_s', active: true } },
	])('identifies a mismatched annual price (%#)', async (override) => {
		const failures = (await run(override)).filter((c) => c.status === 'fail');
		expect(failures).toHaveLength(1);
		expect(failures[0].text).toContain('team · CHF 390.00 pro Sitz und Jahr');
	});

	it('keeps checking after a provider error without printing its contents', async () => {
		const checks = await run({}, true);
		expect(checks.filter((c) => c.status === 'fail')).toHaveLength(1);
		expect(report(checks)).not.toContain('private-provider-error');
	});
});
