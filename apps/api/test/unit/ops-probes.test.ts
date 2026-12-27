import {
	DeleteObjectCommand,
	GetBucketCorsCommand,
	GetBucketVersioningCommand,
	GetObjectLockConfigurationCommand,
	HeadBucketCommand,
	HeadObjectCommand,
	PutObjectCommand,
	S3Client,
} from '@aws-sdk/client-s3';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasDefaultRetention } from '../../src/object-lock.ts';
import { configChecks, connectionChecks, report, type EnvFiles } from '../../src/ops-check.ts';

const env = (api: EnvFiles['api']): EnvFiles => ({ api, collab: {}, powersync: {} });

describe('Transport configuration', () => {
	it.each([
		['smtps://mail.example.test:465', 'ok'],
		['smtp://mail.example.test:587?requireTLS=true', 'ok'],
		['smtp://mail.example.test:587?requireTLS=false', 'fail'],
		['smtp://mail.example.test:587?insecure=true', 'fail'],
		['smtp://mail.example.test:465?secure=true', 'fail'],
		['smtp://mail.example.test:587?requireTLS=true&requireTLS=false', 'fail'],
		['smtp://mail.example.test:587?requireTLS=true&ignoreTLS=true', 'fail'],
		['smtp://mail.example.test:587?requireTLS=true&opportunisticTLS=true', 'fail'],
		['smtps://mail.example.test:465?tls.rejectUnauthorized=false', 'fail'],
		['smtps://mail.example.test:465?secure=false', 'fail'],
		['https://mail.example.test:587?requireTLS=true', 'fail'],
		['smtps://', 'fail'],
		['', 'fail'],
	])('checks the SMTP URL (%#)', (address, status) => {
		const checks = configChecks(env({ SMTP_URL: address }));
		expect(checks.find((check) => check.text === 'SMTP mit TLS')?.status).toBe(status);
	});
	it('also checks the optional relay without logging either password', () => {
		const checks = configChecks(
			env({
				SMTP_URL: 'smtps://user:primary-secret@mail.example.test:465',
				SMTP_RELAY_URL: 'smtp://user:relay-secret@mail.example.test:587',
			}),
		);
		expect(checks.find((check) => check.text === 'SMTP-Relay mit TLS')?.status).toBe('fail');
		expect(report(checks)).not.toMatch(/primary-secret|relay-secret/);
	});
});

describe('Bucket preflight', () => {
	afterEach(() => vi.restoreAllMocks());
	const config = env({
		S3_BUCKET: 'test',
		S3_ENDPOINT: 'https://example.test',
		AWS_ACCESS_KEY_ID: 'key',
		AWS_SECRET_ACCESS_KEY: 'secret',
	});
	const active = { ObjectLockEnabled: 'Enabled', Rule: { DefaultRetention: { Mode: 'GOVERNANCE', Days: 30 } } };
	function storage(fail?: string, lock: unknown = active) {
		const commands: string[] = [];
		vi.spyOn(S3Client.prototype, 'send').mockImplementation(async (command) => {
			commands.push(command.constructor.name);
			if (command.constructor.name === fail) throw Error('service-error-secret');
			if (command instanceof GetBucketVersioningCommand) return { Status: 'Enabled' };
			if (command instanceof GetBucketCorsCommand)
				return { CORSRules: [{ AllowedMethods: ['PUT'], AllowedOrigins: ['*'] }] };
			if (command instanceof GetObjectLockConfigurationCommand) return { ObjectLockConfiguration: lock };
			if (
				command instanceof HeadBucketCommand ||
				command instanceof HeadObjectCommand ||
				command instanceof PutObjectCommand ||
				command instanceof DeleteObjectCommand
			)
				return {};
			throw Error('Unexpected command');
		});
		return commands;
	}
	it('inspects the bucket without writing and identifies the missing proof', async () => {
		const commands = storage();
		const checks = await connectionChecks(config, { readOnly: true });
		expect(commands).toEqual([
			'HeadBucketCommand',
			'GetBucketVersioningCommand',
			'GetBucketCorsCommand',
			'GetObjectLockConfigurationCommand',
		]);
		expect(checks.some((check) => check.status === 'fail')).toBe(false);
		expect(checks.some((check) => check.status === 'warn' && check.text.includes('Schreibprobe'))).toBe(true);
		expect(report(checks)).not.toContain('Bereit.');
	});
	it.each([
		{ ObjectLockEnabled: 'Enabled' },
		{ ObjectLockEnabled: 'Disabled', Rule: active.Rule },
		{ ObjectLockEnabled: 'Enabled', Rule: {} },
		...[
			{ Mode: 'GOVERNANCE' },
			{ Days: 30 },
			{ Mode: 'unexpected-provider-value', Days: 30 },
			{ Mode: 'COMPLIANCE', Days: 0 },
			{ Mode: 'GOVERNANCE', Years: -1 },
			{ Mode: 'GOVERNANCE', Days: 0.5 },
			{ Mode: 'COMPLIANCE', Days: 30, Years: 1 },
		].map((rule) => ({ ObjectLockEnabled: 'Enabled', Rule: { DefaultRetention: rule } })),
	])('rejects missing or invalid default retention without writing (%#)', async (lock) => {
		const commands = storage(undefined, lock);
		const checks = await connectionChecks(config, { readOnly: true });
		expect(checks.find((check) => check.text.includes('Object Lock'))?.status).toBe('fail');
		expect(commands).not.toContain('PutObjectCommand');
		expect(report(checks)).not.toContain('unexpected-provider-value');
	});
	it('accepts annual compliance retention', async () => {
		storage(undefined, { ObjectLockEnabled: 'Enabled', Rule: { DefaultRetention: { Mode: 'COMPLIANCE', Years: 2 } } });
		const checks = await connectionChecks(config, { readOnly: true });
		expect(checks.find((check) => check.text.includes('Object Lock'))?.status).toBe('ok');
	});
	it('rejects a different policy after provisioning even when the bucket has valid retention', () => {
		const requested = { Mode: 'GOVERNANCE', Days: 30 } as const;
		const applied = { ObjectLockEnabled: 'Enabled', Rule: { DefaultRetention: requested } } as const;
		expect(hasDefaultRetention(applied, requested)).toBe(true);
		expect(hasDefaultRetention(applied, { Mode: 'COMPLIANCE', Days: 30 })).toBe(false);
		expect(hasDefaultRetention(applied, { Mode: 'GOVERNANCE', Days: 31 })).toBe(false);
		expect(
			hasDefaultRetention({ ...applied, Rule: { DefaultRetention: { Mode: 'GOVERNANCE', Years: 30 } } }, requested),
		).toBe(false);
	});
	it('runs the full probe by default', async () => {
		const commands = storage();
		const checks = await connectionChecks(config);
		expect(checks.every((check) => check.status === 'ok')).toBe(true);
		expect(commands).toContain('PutObjectCommand');
		expect(commands).toContain('HeadObjectCommand');
		expect(commands).toContain('DeleteObjectCommand');
	});
	it.each(['PutObjectCommand', 'HeadObjectCommand', 'DeleteObjectCommand', 'GetObjectLockConfigurationCommand'])(
		'reports %s failures without provider messages',
		async (failure) => {
			const commands = storage(failure);
			const checks = await connectionChecks(config);
			expect(checks.some((check) => check.status === 'fail')).toBe(true);
			if (failure === 'HeadObjectCommand') expect(commands).toContain('DeleteObjectCommand');
			expect(report(checks)).not.toContain('service-error-secret');
		},
	);
});

describe('Public deployment endpoints', () => {
	const current = { kty: 'OKP', crv: 'Ed25519', kid: 'current', x: 'x'.repeat(43) };
	const config = env({
		TOKEN_ISSUER: 'https://api.example.test/',
		WEB_ORIGIN: 'https://app.example.test',
		SIGNING_KEY: JSON.stringify({ ...current, d: 'z'.repeat(43) }),
	});
	const health = JSON.stringify({ status: 'ok' });
	const jwks = JSON.stringify({ keys: [{ ...current, kid: 'old' }, current] });
	const html = '<meta http-equiv="content-security-policy" content="default-src self">';
	const headers = { 'strict-transport-security': 'max-age=31536000' };
	function serve(status = 200, payloads = [health, jwks, html]) {
		let next = 0;
		return vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, options) => {
			options?.signal?.throwIfAborted();
			return new Response(payloads[next++], { status, headers });
		});
	}
	afterEach(() => vi.restoreAllMocks());

	it('checks the three public addresses directly with a deadline and accepts the active key during rotation', async () => {
		const fetch = serve();
		const checks = await connectionChecks(config, { readOnly: true });
		expect(checks.map((c) => c.status)).toEqual(['ok', 'ok', 'ok']);
		expect(fetch.mock.calls.map(([url]) => url)).toEqual([
			'https://api.example.test/health',
			'https://api.example.test/.well-known/jwks.json',
			'https://app.example.test',
		]);
		for (const [, options] of fetch.mock.calls) {
			expect(options?.redirect).toBe('error');
			expect(options?.signal).toBeInstanceOf(AbortSignal);
		}
	});

	it.each([206, 302, 403, 503])('rejects HTTP %i even with the expected body and headers', async (status) => {
		serve(status);
		const checks = await connectionChecks(config);
		expect(checks.map((c) => c.status)).toEqual(['fail', 'fail', 'fail']);
	});
	it('rejects fallback HTML, different key material under the same ID, and a mere CSP mention', async () => {
		serve(200, [
			'<html>private-reply</html>',
			JSON.stringify({ keys: [{ ...current, x: 'y'.repeat(43) }] }),
			'missing content-security-policy',
		]);
		const checks = await connectionChecks(config);
		expect(checks.map((c) => c.status)).toEqual(['fail', 'fail', 'fail']);
		expect(report(checks)).not.toContain('private-reply');
	});
	it('rejects a non-ready JSON response and missing key IDs', async () => {
		serve(200, ['{"status":"unavailable"}', '{"keys":[{}]}', html]);
		const checks = await connectionChecks(env({ ...config.api, SIGNING_KEY: '{}' }));
		expect(checks.map((c) => c.status)).toEqual(['fail', 'fail', 'ok']);
	});
	it('rejects a private field even on a previous key and disabled HSTS', async () => {
		const fetch = serve();
		fetch
			.mockResolvedValueOnce(Response.json({ status: 'ok' }))
			.mockResolvedValueOnce(Response.json({ keys: [{ ...current, kid: 'old', d: 'private-reply' }, current] }))
			.mockResolvedValueOnce(new Response(html, { headers: { 'strict-transport-security': 'max-age=0' } }));
		const checks = await connectionChecks(config);
		expect(checks.map((c) => c.status)).toEqual(['ok', 'fail', 'fail']);
		expect(report(checks)).not.toContain('private-reply');
	});
	it('reports timeouts without exposing transport errors', async () => {
		const timeout = vi
			.spyOn(AbortSignal, 'timeout')
			.mockImplementation(() => AbortSignal.abort(new Error('private-reply')));
		serve();
		const checks = await connectionChecks(config);
		expect(timeout).toHaveBeenCalledWith(10_000);
		expect(checks.map((c) => c.status)).toEqual(['fail', 'fail', 'fail']);
		expect(report(checks)).not.toContain('private-reply');
	});
});
