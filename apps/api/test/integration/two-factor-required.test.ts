import assert from 'node:assert/strict';
import { afterAll, beforeAll, it } from 'vitest';
import { password, startApi, type Api } from './harness.ts';

let api: Api;
beforeAll(async () => {
	api = await startApi();
});
afterAll(async () => {
	await api?.stop();
});

type Browser = ReturnType<Api['client']>;

/** Sets up and switches on two-factor sign-in for the holder of the token. */
async function enableTwoFactor(browser: Browser, token: string) {
	const setup = await browser.call('POST', '/me/two-factor/setup', { token });
	const enabled = await browser.call('POST', '/me/two-factor/enable', {
		token,
		body: { code: api.totp(setup.body.secret) },
	});
	assert.equal(enabled.status, 200);
	return setup.body.secret as string;
}

/** What the token says about the tenant and the role in it: every tenant route and PowerSync go by these claims. */
const entryOf = async (token: string) => {
	const { tenant_id, role } = await api.tokens.verify(token);
	return { tenantId: tenant_id, admitted: role !== null };
};

it('lets a tenant require two-factor sign-in and keeps its data from members without it', async () => {
	const admin = await api.administrator('mfa-admin@example.ch', 'Sicher AG');
	const nurse = await api.member(admin, 'mfa-nurse@example.ch', ['contacts.read']);
	const settings = (token: string, requireTwoFactor: boolean) =>
		admin.browser.call('POST', '/tenant/settings', { token, body: { requireTwoFactor } });

	// Without a second factor of their own, the administrator cannot require one of everyone.
	const early = await settings(admin.token, true);
	assert.equal(early.status, 409);
	assert.equal(early.body.error.code, 'error.two_factor_needed_first');
	// A member without the right to manage settings cannot switch it at all.
	assert.equal(
		(await nurse.browser.call('POST', '/tenant/settings', { token: nurse.token, body: { requireTwoFactor: true } }))
			.status,
		403,
	);

	await enableTwoFactor(admin.browser, admin.token);
	assert.equal((await settings(admin.token, true)).status, 204);
	const me = await admin.browser.call('GET', '/me', { token: admin.token });
	assert.equal(me.body.tenants[0].requireTwoFactor, true);
	const actions = (
		await api.owner.selectFrom('audit').select('action').where('tenantId', '=', admin.tenantId).execute()
	).map((row) => row.action);
	assert.ok(actions.includes('tenant.two_factor_required'));

	// The nurse's next token carries no tenant: neither the API nor PowerSync hands her the tenant's data.
	const refreshed = await nurse.browser.call('POST', '/auth/refresh', {});
	assert.equal(refreshed.status, 200);
	assert.deepEqual(await entryOf(refreshed.body.accessToken), { tenantId: null, admitted: false });
	const switched = await nurse.browser.call('POST', '/me/tenant', {
		token: refreshed.body.accessToken,
		body: { tenantId: admin.tenantId },
	});
	assert.equal(switched.status, 200);
	assert.deepEqual(await entryOf(switched.body.accessToken), { tenantId: null, admitted: false });
	// She still sees that she belongs to the tenant and that it requires the factor, so the app can ask for it.
	const hers = await nurse.browser.call('GET', '/me', { token: switched.body.accessToken });
	assert.equal(hers.body.tenantId, null);
	assert.equal(hers.body.tenants[0].requireTwoFactor, true);
	assert.equal(hers.body.user.twoFactorEnabled, false);

	// With her own factor the tenant admits her again.
	const secret = await enableTwoFactor(nurse.browser, switched.body.accessToken);
	const admitted = await nurse.browser.call('POST', '/me/tenant', {
		token: switched.body.accessToken,
		body: { tenantId: admin.tenantId },
	});
	assert.deepEqual(await entryOf(admitted.body.accessToken), { tenantId: admin.tenantId, admitted: true });

	// While a tenant requires it, the factor cannot be switched off; once it is optional again, it can.
	api.clock.offset += 31_000;
	const off = () =>
		nurse.browser.call('POST', '/me/two-factor/disable', {
			token: admitted.body.accessToken,
			body: { code: api.totp(secret), password },
		});
	const refused = await off();
	assert.equal(refused.status, 409);
	assert.equal(refused.body.error.code, 'error.two_factor_required');
	assert.equal((await settings(admin.token, false)).status, 204);
	assert.equal((await off()).status, 204);
});
