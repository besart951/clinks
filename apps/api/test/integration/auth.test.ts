import assert from 'node:assert/strict';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { password, startApi, type Api } from './harness.ts';

let api: Api;

beforeAll(async () => {
	api = await startApi();
});

afterAll(async () => {
	await api?.stop();
});

describe('sign-up and sign-in', () => {
	it('verifies the address by code before the first session', async () => {
		const browser = api.client();
		const signUp = await browser.call('POST', '/auth/sign-up', {
			body: { firstName: 'Anna', lastName: 'Muster', email: 'Anna@Example.ch', password },
		});
		assert.equal(signUp.status, 201);
		assert.equal(browser.cookie, null);
		const wrong = await browser.call('POST', '/auth/verify-email', {
			body: { verificationId: signUp.body.verificationId, code: '000000' },
		});
		assert.equal(wrong.status, 400);
		const verified = await browser.call('POST', '/auth/verify-email', {
			body: { verificationId: signUp.body.verificationId, code: api.codeIn('anna@example.ch') },
		});
		assert.equal(verified.status, 200);
		assert.match(browser.cookie ?? '', /^clinks_refresh=/);
		assert.equal(verified.body.refreshToken, undefined, 'browsers never see the refresh token');
		const me = await browser.call('GET', '/me', { token: verified.body.accessToken });
		assert.equal(me.body.user.email, 'anna@example.ch');
		assert.equal(me.body.user.emailVerified, true);
		assert.deepEqual(me.body.tenants, []);
	});

	it('refuses a taken address and localizes the message', async () => {
		await api.signedUp('taken@example.ch');
		const again = await api.client().call('POST', '/auth/sign-up', {
			body: { firstName: 'A', lastName: 'B', email: 'taken@example.ch', password },
			headers: { 'Accept-Language': 'en-US' },
		});
		assert.equal(again.status, 409);
		assert.equal(again.body.error.code, 'error.email_taken');
		assert.equal(again.body.error.message, 'This email address is already in use.');
	});

	it('returns field messages for invalid input', async () => {
		const result = await api
			.client()
			.call('POST', '/auth/sign-up', { body: { firstName: 'A', lastName: 'B', email: 'nope', password: 'short' } });
		assert.equal(result.status, 400);
		assert.equal(result.body.error.code, 'error.validation');
		assert.ok(result.body.error.fields.email);
		assert.ok(result.body.error.fields.password);
	});

	it('signs in, and gives the same answer for an unknown address and a wrong password', async () => {
		await api.signedUp('bruno@example.ch');
		const browser = api.client();
		const ok = await browser.call('POST', '/auth/sign-in', { body: { email: 'bruno@example.ch', password } });
		assert.equal(ok.body.status, 'authenticated');
		const unknown = await api
			.client()
			.call('POST', '/auth/sign-in', { body: { email: 'nobody@example.ch', password } });
		const wrong = await api
			.client()
			.call('POST', '/auth/sign-in', { body: { email: 'bruno@example.ch', password: 'wrong-password' } });
		assert.equal(unknown.status, 401);
		assert.deepEqual(unknown.body, wrong.body);
	});

	it('locks the account after five wrong passwords, even with the right one', async () => {
		await api.signedUp('locked@example.ch');
		for (let attempt = 0; attempt < 5; attempt++)
			await api
				.client()
				.call('POST', '/auth/sign-in', { body: { email: 'locked@example.ch', password: 'wrong-password' } });
		const right = await api.client().call('POST', '/auth/sign-in', { body: { email: 'locked@example.ch', password } });
		assert.equal(right.status, 423);
		assert.equal(right.body.error.code, 'error.account_locked');
	});

	it('limits attempts per address', async () => {
		let last = 0;
		for (let attempt = 0; attempt < 11; attempt++)
			last = (await api.client().call('POST', '/auth/sign-in', { body: { email: 'spray@example.ch', password: 'x' } }))
				.status;
		assert.equal(last, 429);
	});

	it('asks an unverified account for a new code instead of signing it in', async () => {
		const browser = api.client();
		await browser.call('POST', '/auth/sign-up', {
			body: { firstName: 'C', lastName: 'D', email: 'later@example.ch', password },
		});
		const signIn = await browser.call('POST', '/auth/sign-in', { body: { email: 'later@example.ch', password } });
		assert.equal(signIn.body.status, 'verify_email');
		const verified = await browser.call('POST', '/auth/verify-email', {
			body: { verificationId: signIn.body.verificationId, code: api.codeIn('later@example.ch') },
		});
		assert.equal(verified.status, 200);
		const codes = await api.owner
			.selectFrom('auth.oneTimeTokens')
			.innerJoin('users', 'users.id', 'auth.oneTimeTokens.userId')
			.select('usedAt')
			.where('email', '=', 'later@example.ch')
			.where('purpose', '=', 'verify_email')
			.execute();
		assert.equal(codes.length, 2);
		assert.ok(
			codes.every((row) => row.usedAt),
			'verification retires all codes for that account',
		);
	});

	it('verifies a pending account with an enrolled factor and directs it to complete sign-in', async () => {
		const browser = api.client();
		const email = 'pending-factor@example.ch';
		const signup = await browser.call('POST', '/auth/sign-up', {
			body: { firstName: 'F', lastName: 'T', email, password },
		});
		const user = await api.owner.selectFrom('users').select('id').where('email', '=', email).executeTakeFirstOrThrow();
		await api.owner
			.updateTable('auth.credentials')
			.set({ totpEnabledAt: new Date(), totpSecret: Buffer.alloc(20, 1) })
			.where('userId', '=', user.id)
			.execute();

		const verified = await browser.call('POST', '/auth/verify-email', {
			body: { verificationId: signup.body.verificationId, code: api.codeIn(email) },
		});
		assert.equal(verified.body.error.code, 'error.verified_sign_in_required');
		assert.equal(browser.cookie, null);
		const devices = await api.owner
			.selectFrom('auth.refreshTokens')
			.select('id')
			.where('userId', '=', user.id)
			.execute();
		assert.deepEqual(devices, []);
		const next = await browser.call('POST', '/auth/sign-in', { body: { email, password } });
		assert.equal(next.body.status, 'two_factor');
	});

	it('limits verification resend per account even as verification ids rotate', async () => {
		const signUp = await api.client().call('POST', '/auth/sign-up', {
			body: { firstName: 'R', lastName: 'S', email: 'resend-limit@example.ch', password },
		});
		let verificationId = signUp.body.verificationId as string;
		for (let i = 0; i < 3; i++) {
			const res = await api.client().call('POST', '/auth/verify-email/resend', { body: { verificationId } });
			assert.equal(res.status, 200);
			verificationId = res.body.verificationId as string;
		}
		const blocked = await api.client().call('POST', '/auth/verify-email/resend', { body: { verificationId } });
		assert.equal(blocked.status, 429);
	});
});

describe('tokens', () => {
	it('rotates the refresh token and revokes the device when an old one comes back', async () => {
		const { browser } = await api.signedUp('rotate@example.ch');
		const stolen = browser.cookie;
		const first = await browser.call('POST', '/auth/refresh', { body: {} });
		assert.equal(first.status, 200);
		assert.notEqual(browser.cookie, stolen);
		const current = browser.cookie;

		const thief = api.client();
		thief.cookie = stolen;
		api.clock.offset += 60_000;
		assert.equal((await thief.call('POST', '/auth/refresh', { body: {} })).status, 401);
		browser.cookie = current;
		assert.equal(
			(await browser.call('POST', '/auth/refresh', { body: {} })).status,
			401,
			'the whole family is revoked',
		);
		assert.equal(
			(await browser.call('GET', '/me', { token: first.body.accessToken })).status,
			401,
			'and its access tokens too',
		);
	});

	it('preserves the cookie on concurrent refresh within grace and prevents refresh/sign-out resurrection', async () => {
		const { browser } = await api.signedUp('concurrent-refresh@example.ch');
		const cookie = browser.cookie;
		const tab1 = api.client();
		const tab2 = api.client();
		tab1.cookie = cookie;
		tab2.cookie = cookie;

		const [res1, res2] = await Promise.all([
			tab1.call('POST', '/auth/refresh', { body: {} }),
			tab2.call('POST', '/auth/refresh', { body: {} }),
		]);
		const winner = res1.status === 200 ? res1 : res2;
		const loser = res1.status === 200 ? res2 : res1;
		assert.equal(winner.status, 200);
		assert.equal(loser.status, 401);
		assert.equal(loser.headers.get('set-cookie'), null, 'concurrent refresh within grace does not wipe the cookie');

		const winnerCookie = res1.status === 200 ? tab1.cookie : tab2.cookie;
		const followUp = api.client();
		followUp.cookie = winnerCookie;
		assert.equal((await followUp.call('POST', '/auth/refresh', { body: {} })).status, 200);

		// Concurrent sign-out vs refresh must never leave an active unrevoked token.
		const latestCookie = followUp.cookie;
		const racer = api.client();
		racer.cookie = latestCookie;
		await Promise.all([
			followUp.call('POST', '/auth/sign-out', { body: {} }),
			racer.call('POST', '/auth/refresh', { body: {} }),
		]);
		assert.equal((await racer.call('POST', '/auth/refresh', { body: {} })).status, 401);
	});

	it('refuses refresh and sign-out without the client header (no cross-site forms)', async () => {
		const { browser } = await api.signedUp('csrf@example.ch');
		const refreshResult = await browser.call('POST', '/auth/refresh', { body: {}, headers: { 'X-Clinks-Client': '' } });
		assert.equal(refreshResult.status, 401);
		const signOutResult = await browser.call('POST', '/auth/sign-out', {
			body: {},
			headers: { 'X-Clinks-Client': '' },
		});
		assert.equal(signOutResult.status, 401);
	});

	it('rejects tampered, expired, foreign and revoked access tokens', async () => {
		const { browser, token } = await api.signedUp('tokens@example.ch');
		const [header, payload, signature] = token.split('.');
		const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
		const forged = [
			header,
			Buffer.from(JSON.stringify({ ...claims, sub: crypto.randomUUID() })).toString('base64url'),
			signature,
		].join('.');
		assert.equal((await browser.call('GET', '/me', { token: forged })).status, 401);

		const expired = await api.tokens.issue(
			{ sub: claims.sub, sid: claims.sid, tenant_id: null, role: null },
			new Date(Date.now() + api.clock.offset - 20 * 60_000),
		);
		assert.equal((await browser.call('GET', '/me', { token: expired.token })).status, 401);

		const { TokenService } = await import('../../src/tokens.ts');
		const other = await TokenService.create({ issuer: 'http://test', audience: 'clinks' });
		const foreign = await other.issue({ sub: claims.sub, sid: claims.sid, tenant_id: null, role: null });
		assert.equal((await browser.call('GET', '/me', { token: foreign.token })).status, 401);

		assert.equal((await browser.call('GET', '/me', { token })).status, 200);
		await browser.call('POST', '/auth/sign-out', { token, body: {} });
		assert.equal((await browser.call('GET', '/me', { token })).status, 401, 'signed-out device');
		assert.equal(browser.cookie, null);
	});

	it('signs a device out by its cookie when the access token has expired', async () => {
		const { browser } = await api.signedUp('expired-out@example.ch');
		const cookie = browser.cookie;
		await browser.call('POST', '/auth/sign-out', { body: {} });
		const replay = api.client();
		replay.cookie = cookie;
		assert.equal((await replay.call('POST', '/auth/refresh', { body: {} })).status, 401);
	});

	it('publishes the public key as JWKS', async () => {
		const jwks = await api.client().call('GET', '/.well-known/jwks.json');
		assert.equal(jwks.body.keys.length, 1);
		assert.equal(jwks.body.keys[0].crv, 'Ed25519');
		assert.equal(jwks.body.keys[0].d, undefined, 'never the private part');
	});

	it('lists and revokes devices', async () => {
		const { token } = await api.signedUp('devices@example.ch');
		const laptop = api.client();
		await laptop.call('POST', '/auth/sign-in', { body: { email: 'devices@example.ch', password } });
		const sessions = await api.client().call('GET', '/me/sessions', { token });
		assert.equal(sessions.body.length, 2);
		const other = sessions.body.find((session: { current: boolean }) => !session.current);
		await api.client().call('DELETE', `/me/sessions/${other.id}`, { token });
		assert.equal((await laptop.call('POST', '/auth/refresh', { body: {} })).status, 401);
	});
});

describe('two-factor sign-in', () => {
	it('encrypts secrets at rest, prevents TOTP replay within a step and requires password to disable', async () => {
		const { token } = await api.signedUp('totp@example.ch');
		const setup = await api.client().call('POST', '/me/two-factor/setup', { token });
		assert.match(setup.body.otpauthUri, /^otpauth:\/\/totp\//);

		const storedSecret = await api.owner
			.selectFrom('auth.credentials')
			.innerJoin('users', 'users.id', 'auth.credentials.userId')
			.select('totpSecret')
			.where('users.email', '=', 'totp@example.ch')
			.executeTakeFirstOrThrow();
		assert.ok(
			storedSecret.totpSecret && storedSecret.totpSecret.length > 20,
			'secret is JWE ciphertext, not raw bytes',
		);

		// One code for the enrollment and for the replay below: read again later, the clock may have moved to the
		// next 30s step, where the code would be a fresh one.
		const enrollmentCode = api.totp(setup.body.secret);
		const enable = () => api.client().call('POST', '/me/two-factor/enable', { token, body: { code: enrollmentCode } });
		const enrollment = await Promise.all([enable(), enable()]);
		assert.deepEqual(enrollment.map((r) => r.status).sort(), [200, 400]);
		const enabled = enrollment.find((r) => r.status === 200)!;
		assert.equal(enabled.body.recoveryCodes.length, 10);

		const browser = api.client();
		api.config.AUTH_REGULAR_LOGIN_MFA_PAUSED = true;
		try {
			const paused = await api.client().call('POST', '/auth/sign-in', { body: { email: 'totp@example.ch', password } });
			assert.equal(paused.body.status, 'authenticated');
			await api.owner
				.updateTable('users')
				.set({ globalRole: 'super_administrator' })
				.where('email', '=', 'totp@example.ch')
				.execute();
			const privileged = await browser.call('POST', '/auth/sign-in', { body: { email: 'totp@example.ch', password } });
			assert.equal(privileged.body.status, 'two_factor');
		} finally {
			api.config.AUTH_REGULAR_LOGIN_MFA_PAUSED = false;
			await api.owner.updateTable('users').set({ globalRole: null }).where('email', '=', 'totp@example.ch').execute();
		}
		const signIn = await browser.call('POST', '/auth/sign-in', { body: { email: 'totp@example.ch', password } });
		assert.equal(signIn.body.status, 'two_factor');
		assert.equal(browser.cookie, null, 'no session before the second factor');

		// Reusing the enrollment code in the same 30s time step is blocked against replay.
		const replaySameStep = await browser.call('POST', '/auth/two-factor', {
			body: { challengeId: signIn.body.challengeId, code: enrollmentCode },
		});
		assert.equal(replaySameStep.status, 400);

		api.clock.offset += 30_000;
		const freshChallenge = await api
			.client()
			.call('POST', '/auth/sign-in', { body: { email: 'totp@example.ch', password } });
		const wrong = await browser.call('POST', '/auth/two-factor', {
			body: { challengeId: freshChallenge.body.challengeId, code: '123456' },
		});
		assert.equal(wrong.status, 400);
		const ok = await browser.call('POST', '/auth/two-factor', {
			body: { challengeId: freshChallenge.body.challengeId, code: api.totp(setup.body.secret) },
		});
		assert.equal(ok.status, 200);
		const replayChallenge = await browser.call('POST', '/auth/two-factor', {
			body: { challengeId: freshChallenge.body.challengeId, code: api.totp(setup.body.secret) },
		});
		assert.equal(replayChallenge.status, 400, 'a challenge works once');

		// Concurrent confirmations on the same challengeId with distinct valid recovery codes can succeed at most once.
		api.clock.offset += 30_000;
		const raceSignIn = await api
			.client()
			.call('POST', '/auth/sign-in', { body: { email: 'totp@example.ch', password } });
		const [raceA, raceB] = await Promise.all([
			api.client().call('POST', '/auth/two-factor', {
				body: { challengeId: raceSignIn.body.challengeId, code: enabled.body.recoveryCodes[1] },
			}),
			api.client().call('POST', '/auth/two-factor', {
				body: { challengeId: raceSignIn.body.challengeId, code: enabled.body.recoveryCodes[2] },
			}),
		]);
		assert.deepEqual(
			[raceA.status, raceB.status].sort((a, b) => a - b),
			[200, 400],
		);

		const recovery = enabled.body.recoveryCodes[0];
		const second = await api.client().call('POST', '/auth/sign-in', { body: { email: 'totp@example.ch', password } });
		assert.equal(
			(
				await api
					.client()
					.call('POST', '/auth/two-factor', { body: { challengeId: second.body.challengeId, code: recovery } })
			).status,
			200,
		);
		const third = await api.client().call('POST', '/auth/sign-in', { body: { email: 'totp@example.ch', password } });
		assert.equal(
			(
				await api
					.client()
					.call('POST', '/auth/two-factor', { body: { challengeId: third.body.challengeId, code: recovery } })
			).status,
			400,
		);

		api.clock.offset += 30_000;
		const wrongPw = await api.client().call('POST', '/me/two-factor/disable', {
			token,
			body: { code: api.totp(setup.body.secret), password: 'wrong-password' },
		});
		assert.equal(wrongPw.status, 400);
		assert.ok(wrongPw.body.error.fields.password);

		const disabled = await api.client().call('POST', '/me/two-factor/disable', {
			token,
			body: { code: api.totp(setup.body.secret), password },
		});
		assert.equal(disabled.status, 204);

		// Repeated disable attempts hit the per-user rate limit (5 attempts / 15 min).
		let lastDisableStatus = 0;
		for (let i = 0; i < 4; i++) {
			lastDisableStatus = (
				await api.client().call('POST', '/me/two-factor/disable', {
					token,
					body: { code: '000000', password: 'wrong' },
				})
			).status;
		}
		assert.equal(lastDisableStatus, 429);
	});
});

describe('password reset', () => {
	it('sets a new password by link and signs every device out', async () => {
		const { browser } = await api.signedUp('reset@example.ch');
		const unknown = await api
			.client()
			.call('POST', '/auth/password-reset/request', { body: { email: 'ghost@example.ch' } });
		assert.equal(unknown.status, 204, 'same answer for unknown addresses');
		await api.client().call('POST', '/auth/password-reset/request', { body: { email: 'reset@example.ch' } });
		const token = api.linkTokenIn('reset@example.ch');
		assert.ok(
			api.mailer.last('reset@example.ch').text.includes(`/#/forgot-password?token=${encodeURIComponent(token)}`),
		);
		await api.client().call('POST', '/auth/password-reset/request', { body: { email: 'reset@example.ch' } });
		const reset = await api
			.client()
			.call('POST', '/auth/password-reset', { body: { token, password: 'a-brand-new-password' } });
		assert.equal(reset.status, 204);
		const links = await api.owner
			.selectFrom('auth.oneTimeTokens')
			.innerJoin('users', 'users.id', 'auth.oneTimeTokens.userId')
			.select('usedAt')
			.where('email', '=', 'reset@example.ch')
			.where('purpose', '=', 'reset_password')
			.execute();
		assert.equal(links.length, 2);
		assert.ok(
			links.every((row) => row.usedAt),
			'reset retires all outstanding reset links',
		);
		assert.equal(
			(await api.client().call('POST', '/auth/password-reset', { body: { token, password: 'again-a-new-password' } }))
				.status,
			400,
			'single use',
		);
		assert.equal((await browser.call('POST', '/auth/refresh', { body: {} })).status, 401);
		const signIn = await api
			.client()
			.call('POST', '/auth/sign-in', { body: { email: 'reset@example.ch', password: 'a-brand-new-password' } });
		assert.equal(signIn.body.status, 'authenticated');
	});

	it('retires pending reset links when an authenticated user changes their password', async () => {
		const email = 'change-with-pending-reset@example.ch';
		const { browser, token } = await api.signedUp(email);
		await browser.call('POST', '/auth/password-reset/request', { body: { email } });
		const changed = await browser.call('POST', '/me/password', {
			token,
			body: { currentPassword: password, newPassword: 'my-new-long-password' },
		});
		assert.equal(changed.status, 204);
		const reset = await api.owner
			.selectFrom('auth.oneTimeTokens')
			.innerJoin('users', 'users.id', 'auth.oneTimeTokens.userId')
			.select('usedAt')
			.where('email', '=', email)
			.where('purpose', '=', 'reset_password')
			.executeTakeFirstOrThrow();
		assert.ok(reset.usedAt);
	});

	it('refuses an expired link', async () => {
		await api.signedUp('late@example.ch');
		await api.client().call('POST', '/auth/password-reset/request', { body: { email: 'late@example.ch' } });
		const token = api.linkTokenIn('late@example.ch');
		api.clock.offset += 61 * 60_000;
		const reset = await api
			.client()
			.call('POST', '/auth/password-reset', { body: { token, password: 'a-brand-new-password' } });
		assert.equal(reset.status, 400);
		assert.equal(reset.body.error.code, 'error.reset_link_invalid');
	});
});

describe('session expiration and token pruning', () => {
	it('rejects sessions whose refresh token expired and prunes expired tokens', async () => {
		const { pruneExpiredTokens } = await import('../../src/services/auth/token-retention.ts');
		const { token } = await api.signedUp('expire-session@example.ch');
		const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
		await api.owner
			.updateTable('auth.refreshTokens')
			.set({ expiresAt: new Date(Date.now() + api.clock.offset - 1_000) })
			.where('familyId', '=', claims.sid)
			.execute();
		assert.equal((await api.client().call('GET', '/me', { token })).status, 401);
		const pruned = await pruneExpiredTokens(api.owner, new Date(Date.now() + api.clock.offset));
		assert.ok(pruned.refreshTokens >= 1);
	});
});
