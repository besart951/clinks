import { withDocumentStores } from '../../src/adapters/documents/tenant-stores.ts';
import assert from 'node:assert/strict';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { loadConfig } from '../../src/config.ts';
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

describe('recovery codes', () => {
	it('have three groups of four unambiguous characters', () => {
		assert.match(recoveryCode(), /^[a-hj-km-np-z2-9]{4}-[a-hj-km-np-z2-9]{4}-[a-hj-km-np-z2-9]{4}$/);
	});
});

describe('private report reminders', () => {
	it('requires explicit production activation after the sync rules have been rolled out', () => {
		const production = {
			NODE_ENV: 'production',
			SIGNING_KEY: 'test',
			STORAGE_SECRET_KEY: 'test',
			S3_ENDPOINT: 'https://storage.example.org',
			S3_BUCKET: 'test',
		};
		assert.equal(loadConfig(production).REPORT_TASK_WORKER, false);
		assert.equal(loadConfig({ ...production, REPORT_TASK_WORKER: 'true' }).REPORT_TASK_WORKER, true);
		assert.equal(loadConfig({}).REPORT_TASK_WORKER, true);
		assert.equal(loadConfig({ REPORT_TASK_WORKER: 'false' }).REPORT_TASK_WORKER, false);
	});
});

describe('CORS and ALLOWED_ORIGINS', () => {
	it('parses ALLOWED_ORIGINS and allows only listed origins', async () => {
		const config = loadConfig({ ALLOWED_ORIGINS: 'http://tauri.localhost, https://desktop.example.ch ' });
		assert.deepEqual(config.ALLOWED_ORIGINS, ['http://tauri.localhost', 'https://desktop.example.ch']);
		const app = createApp({
			config,
			services: withDocumentStores({
				db: {} as never,
				secrets: SecretBox.ephemeral(),
				tokens: await TokenService.create({ issuer: 'http://test', audience: 'clinks' }),
				mailer: { send: async () => {} },
				resolveTxt: async () => [],
				limiter: new RateLimiter(),
				config,
				now: () => new Date(),
			}),
		});
		const allowed = await app.request('/.well-known/jwks.json', { headers: { Origin: 'http://tauri.localhost' } });
		expect(allowed.headers.get('access-control-allow-origin')).toBe('http://tauri.localhost');
		const blocked = await app.request('/.well-known/jwks.json', { headers: { Origin: 'https://evil.example.com' } });
		expect(blocked.headers.get('access-control-allow-origin')).toBeNull();
	});
});
