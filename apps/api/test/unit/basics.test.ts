import assert from 'node:assert/strict';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { loadConfig } from '../../src/config.ts';
import { CompactEncrypt } from 'jose';
import { recoveryCode, SecretBox } from '../../src/crypto.ts';
import { pickLocale, translate } from '../../src/i18n.ts';
import { RateLimiter } from '../../src/rate-limit.ts';
import { TokenService } from '../../src/tokens.ts';

describe('RateLimiter', () => {
	it('bounds cardinality without reopening active windows and recovers expired slots', () => {
		let now = 0;
		const limiter = new RateLimiter(() => now, 2);
		assert.equal(limiter.attempt('a', 1, 10), true);
		assert.equal(limiter.attempt('b', 1, 20), true);
		assert.equal(limiter.attempt('c', 1, 10), true);
		assert.equal(limiter.attempt('a', 1, 10), false);
		now = 10;
		assert.equal(limiter.attempt('c', 1, 10), true);
		assert.equal(limiter.attempt('b', 1, 20), false);
	});
	it('stays open for new keys when flooded, without lifting a block', () => {
		const limiter = new RateLimiter(() => 0, 3);
		assert.equal(limiter.attempt('victim', 2, 100), true);
		for (let i = 0; i < 50; i++) limiter.attempt('other-' + i, 5, 100);
		assert.equal(limiter.attempt('victim', 2, 100), true);
		assert.equal(limiter.attempt('victim', 2, 100), false);
	});
	it('isolates overflow between endpoints and keeps a shared counter when exact space becomes available', () => {
		const limiter = new RateLimiter(() => 0, 1);
		limiter.attempt('held', 1, 100);
		assert.equal(limiter.attempt('login:alice', 1, 100), true);
		for (let i = 0; i < 6000; i++) limiter.attempt('login:' + i, 1, 100);
		assert.equal(limiter.attempt('booking:alice', 1, 100), true);
		limiter.reset('held');
		assert.equal(limiter.attempt('login:alice', 1, 100), false);
	});
	it('allows the limit per window, then resets', () => {
		let now = 0;
		const limiter = new RateLimiter(() => now);
		assert.deepEqual(
			[1, 2, 3].map(() => limiter.attempt('k', 2, 1000)),
			[true, true, false],
		);
		now = 1000;
		assert.equal(limiter.attempt('k', 2, 1000), true);
	});
});

describe('i18n', () => {
	it('picks the closest catalog language', () => {
		assert.equal(pickLocale('en-GB,en;q=0.8'), 'en-US');
		assert.equal(pickLocale('fr-CH'), 'de-CH');
		assert.equal(pickLocale(null), 'de-CH');
	});

	it('fills placeholders', () => {
		assert.match(translate('de-CH', 'mail.verify_email.body', { code: '123456' }), /123456/);
	});
});

describe('SecretBox', () => {
	const [first, second, third] = [1, 2, 3].map((fill) => Buffer.alloc(32, fill));

	it('reads what an earlier key sealed and seals with the current one', async () => {
		const before = new SecretBox(first);
		const sealed = await before.seal('s3-secret', 'tenant-a');
		const after = new SecretBox(second, [first]);
		expect(await after.open(sealed, 'tenant-a')).toBe('s3-secret');
		const fresh = await after.seal('new-secret', 'tenant-a');
		// The old key alone no longer reads what the new one sealed; the header names the key that did.
		await expect(before.open(fresh, 'tenant-a')).rejects.toThrow('no longer configured');
		expect(JSON.parse(Buffer.from(fresh.split('.')[0], 'base64url').toString()).kid).toBe(after.keyIds[0]);
		expect(after.keyIds).toEqual([new SecretBox(second).keyIds[0], before.keyIds[0]]);
		// A third key keeps both earlier ones readable.
		const later = SecretBox.fromBase64(
			third.toString('base64'),
			`${second.toString('base64')}, ${first.toString('base64')}`,
		);
		expect(await later.open(sealed, 'tenant-a')).toBe('s3-secret');
		expect(await later.open(fresh, 'tenant-a')).toBe('new-secret');
	});

	it('reads a secret sealed before keys had ids, with whichever key sealed it', async () => {
		const legacy = await new CompactEncrypt(new TextEncoder().encode('old'))
			.setProtectedHeader({ alg: 'dir', enc: 'A256GCM', ctx: 'tenant-a' })
			.encrypt(first);
		expect(await new SecretBox(first).open(legacy, 'tenant-a')).toBe('old');
		expect(await new SecretBox(second, [first]).open(legacy, 'tenant-a')).toBe('old');
		await expect(new SecretBox(second).open(legacy, 'tenant-a')).rejects.toThrow();
	});

	it('still refuses a secret in another context and a key of the wrong size', async () => {
		const box = new SecretBox(second, [first]);
		await expect(box.open(await box.seal('x', 'tenant-a'), 'tenant-b')).rejects.toThrow('another context');
		expect(() => new SecretBox(second, [Buffer.alloc(16)])).toThrow('32 bytes');
	});

	it('keeps tokens and tags of links that are already out when the key changes', () => {
		const before = new SecretBox(first);
		const after = new SecretBox(second, [first]);
		expect(after.deriveToken('contract-1', 'contract-sign')).toBe(before.deriveToken('contract-1', 'contract-sign'));
		expect(after.mac('a-b-c', 'unsubscribe')).toBe(before.mac('a-b-c', 'unsubscribe'));
	});
});

describe('recovery codes', () => {
	it('have three groups of four unambiguous characters', () => {
		assert.match(recoveryCode(), /^[a-hj-km-np-z2-9]{4}-[a-hj-km-np-z2-9]{4}-[a-hj-km-np-z2-9]{4}$/);
	});
});

describe('CORS and ALLOWED_ORIGINS', () => {
	it('parses ALLOWED_ORIGINS and allows only listed origins', async () => {
		const config = loadConfig({ ALLOWED_ORIGINS: 'http://tauri.localhost, https://desktop.example.ch ' });
		assert.deepEqual(config.ALLOWED_ORIGINS, ['http://tauri.localhost', 'https://desktop.example.ch']);
		const app = createApp({
			config,
			services: {
				db: {} as never,
				secrets: SecretBox.ephemeral(),
				tokens: await TokenService.create({ issuer: 'http://test', audience: 'clinks' }),
				mailer: { send: async () => {} },
				limiter: new RateLimiter(),
				config,
				now: () => new Date(),
			},
		});
		const allowed = await app.request('/.well-known/jwks.json', { headers: { Origin: 'http://tauri.localhost' } });
		expect(allowed.headers.get('access-control-allow-origin')).toBe('http://tauri.localhost');
		const blocked = await app.request('/.well-known/jwks.json', { headers: { Origin: 'https://evil.example.com' } });
		expect(blocked.headers.get('access-control-allow-origin')).toBeNull();
	});
});
