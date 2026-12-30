import { CompactSign, exportSPKI, generateKeyPair } from 'jose';
import assert from 'node:assert/strict';
import { it } from 'vitest';
import { sendPushBatch } from '../../src/services/messaging/push-delivery.ts';
import { password, startApi } from './harness.ts';
import { duringChange } from './concurrent-write.ts';

async function stagedPhone(api: Awaited<ReturnType<typeof startApi>>) {
	const email = 'phone@example.ch';
	const { browser, token } = await api.signedUp(email);
	const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true });
	const proof = (s: string) => new CompactSign(Buffer.from(s)).setProtectedHeader({ alg: 'RS256' }).sign(privateKey);
	const link = await browser.call('POST', '/me/phones/start', { token, body: { password } });
	assert.equal(link.status, 200);
	const body = {
		token: link.body.token,
		label: 'Test phone',
		publicKey: (await exportSPKI(publicKey)).split('\n').slice(1, -1).join(''),
		proof: await proof('clinks.pair.' + link.body.token),
	};
	const pair = await browser.call('POST', '/me/phones/pair', { token, body });
	assert.equal(pair.status, 200, JSON.stringify(pair.body));
	assert.equal(pair.body.recoveryCodes.length, 10);
	assert.equal((await browser.call('POST', '/me/phones/pair', { token, body })).status, 400);
	const status = async () => (await browser.call('GET', '/me/phones', { token })).body;
	assert.deepEqual(await status(), { devices: [], requests: [], awaitingConfirmation: true });
	assert.equal(await api.db.selectFrom('auth.recoveryCodes').select('id').executeTakeFirst(), undefined);
	const id = pair.body.id;
	const confirm = (signature: string, access = token) =>
		browser.call('POST', '/me/phones/confirm', { token: access, body: { id, proof: signature } });

	return { email, browser, token, proof, body, pair, status, id, confirm };
}

it('pairs once, verifies a device signature and browser secret, spends the request and retains recovery after revocation', async () => {
	const api = await startApi();
	try {
		const { email, browser, token, proof, body, pair, status, id, confirm } = await stagedPhone(api);
		api.clock.offset += 301000;
		assert.equal((await status()).awaitingConfirmation, false);
		assert.equal((await confirm(await proof('clinks.confirm.' + id))).status, 400);
		api.clock.offset -= 301000;
		const signature = await proof('clinks.confirm.' + id);
		const otherSession = await api.client().call('POST', '/auth/sign-in', { body: { email, password } });
		assert.equal(otherSession.body.status, 'authenticated');
		assert.equal((await confirm(signature, otherSession.body.session.accessToken)).status, 400);
		assert.equal((await confirm(body.proof)).status, 403);
		assert.equal((await confirm(signature)).status, 204);
		assert.equal((await confirm(signature)).status, 204);
		assert.equal((await api.db.selectFrom('auth.recoveryCodes').select('id').execute()).length, 10);
		const pushToken = 'synthetic-device-registration-unique-123456';
		const register = () =>
			browser.call('POST', '/me/push', { token, body: { token: pushToken, login: true, activity: false } });
		assert.equal((await register()).status, 403);
		api.config.FCM_SERVICE_ACCOUNT = 'configured';
		assert.equal((await register()).status, 204);
		const state = await browser.call('GET', '/me/push', { token });
		assert.deepEqual(state.body, { available: true, login: true, activity: false });
		const stored = await api.db.selectFrom('auth.pushDevices').select('sealedToken').executeTakeFirstOrThrow();
		assert(!stored.sealedToken.includes(pushToken));
		const sent: string[] = [];
		const send = () =>
			sendPushBatch(
				{ db: api.db, secrets: api.services.secrets, now: () => new Date(Date.now() + api.clock.offset) },
				async (device, body, ttl) => {
					assert.equal(device, pushToken);
					assert(ttl > 0 && ttl <= 90);
					assert(!body.includes(email));
					sent.push(body);
					return 'sent';
				},
			);
		const pc = api.client();
		const login = async () => (await pc.call('POST', '/auth/sign-in', { body: { email, password } })).body;
		const attempt = await login();
		assert.equal((await register()).status, 204); // Cold start with the same token must preserve the login notification.
		await Promise.all([send(), send()]);
		assert.equal(sent.length, 1);
		assert.match(attempt.phone.number, /^\d{2}$/);
		assert.equal((await status()).awaitingConfirmation, false);
		const { devices, requests } = await status();
		assert.equal(requests[0].number, undefined);
		const decide = async (nonce: string, answer: string) =>
			browser.call('POST', '/me/phones/answer', {
				token,
				body: { nonce, answer, proof: await proof('clinks.login.' + nonce + '.' + answer) },
			});
		const poll = async (challengeId: string, secret: string) =>
			(await pc.call('POST', '/auth/phone', { body: { challengeId, secret } })).body;
		const check = () => poll(attempt.challengeId, attempt.phone.secret);
		assert.equal((await check()).status, 'pending');
		const forged = await browser.call('POST', '/me/phones/answer', {
			token,
			body: { nonce: requests[0].nonce, answer: attempt.phone.number, proof: await proof('clinks.login.tampered') },
		});
		assert.equal(forged.status, 403);
		assert.equal((await decide(requests[0].nonce, attempt.phone.number)).status, 204);
		assert.equal((await poll(attempt.challengeId, 'a'.repeat(43))).status, 'denied');
		const result = await check();
		assert.equal(result.status, 'authenticated');
		assert.equal(result.session.refreshToken, undefined);
		assert.equal((await check()).status, 'denied');
		const second = await login();
		const { nonce } = (await status()).requests[0];
		for (let n = 0; n < 3; n++)
			assert.equal((await decide(nonce, second.phone.number === '99' ? '98' : '99')).status, 400);
		assert.equal((await decide(nonce, second.phone.number)).status, 400);
		assert.equal((await poll(second.challengeId, second.phone.secret)).status, 'denied');
		await send();
		assert.equal(sent.length, 1);
		const expired = await login();
		const outstanding = (await status()).requests[0];
		api.clock.offset += 91000;
		assert.equal((await decide(outstanding.nonce, expired.phone.number)).status, 400);
		assert.equal((await poll(expired.challengeId, expired.phone.secret)).status, 'denied');
		await send();
		assert.equal(sent.length, 1);
		assert.equal(
			(await pc.call('POST', '/me/phones/revoke', { token: result.session.accessToken, body: { id: devices[0].id } }))
				.status,
			204,
		);
		assert.equal(await api.db.selectFrom('auth.pushDevices').select('familyId').executeTakeFirst(), undefined);
		const recovery = await login();
		assert.equal(recovery.status, 'two_factor');
		assert.equal(recovery.phone, undefined);
		assert.equal(
			(
				await pc.call('POST', '/auth/two-factor', {
					body: { challengeId: recovery.challengeId, code: pair.body.recoveryCodes[0] },
				})
			).status,
			200,
		);
		const disable = await pc.call('POST', '/me/two-factor/disable', {
			token: result.session.accessToken,
			body: { password, code: pair.body.recoveryCodes[1] },
		});
		assert.equal(disable.status, 204, JSON.stringify(disable.body));
		assert.equal((await login()).status, 'authenticated');
	} finally {
		await api.stop();
	}
}, 60000);

it('does not register a phone on a family revoked while confirmation waited for the account', async () => {
	const api = await startApi();
	try {
		const { confirm, proof, id } = await stagedPhone(api);
		const signature = await proof('clinks.confirm.' + id);
		const result = await duringChange(
			api.db,
			(tx) => tx.selectFrom('auth.credentials').select('userId').forUpdate().execute(),
			() => confirm(signature),
			(tx) =>
				tx.updateTable('auth.refreshTokens').set({ revokedAt: new Date() }).where('revokedAt', 'is', null).execute(),
		);
		assert.equal(result.status, 401);
		assert.deepEqual(await api.db.selectFrom('auth.phoneDevices').select('id').execute(), []);
		assert.deepEqual(await api.db.selectFrom('auth.recoveryCodes').select('id').execute(), []);
	} finally {
		await api.stop();
	}
}, 30000);

it('retires a pending number match when the same login finishes with a recovery code', async () => {
	const api = await startApi();
	try {
		const { confirm, proof, id, email, pair, browser, token, status } = await stagedPhone(api);
		assert.equal((await confirm(await proof('clinks.confirm.' + id))).status, 204);
		const pc = api.client();
		const { challengeId, phone } = (await pc.call('POST', '/auth/sign-in', { body: { email, password } })).body;
		const { nonce } = (await status()).requests[0];
		const resumed = await pc.call('POST', '/auth/two-factor', {
			body: { challengeId, code: pair.body.recoveryCodes[0] },
		});
		assert.equal(resumed.status, 200);
		assert.deepEqual((await status()).requests, []);
		const poll = await pc.call('POST', '/auth/phone', { body: { challengeId, secret: phone.secret } });
		const answer = await browser.call('POST', '/me/phones/answer', {
			token,
			body: { nonce, answer: phone.number, proof: await proof('clinks.login.' + nonce + '.' + phone.number) },
		});
		assert.deepEqual([poll.body.status, answer.status], ['denied', 400]);
	} finally {
		await api.stop();
	}
}, 30000);
