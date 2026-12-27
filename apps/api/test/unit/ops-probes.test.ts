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
	function storage(fail?: string) {
		const commands: string[] = [];
		vi.spyOn(S3Client.prototype, 'send').mockImplementation(async (command) => {
			commands.push(command.constructor.name);
			if (command.constructor.name === fail) throw Error('service-error-secret');
			if (command instanceof GetBucketVersioningCommand) return { Status: 'Enabled' };
			if (command instanceof GetBucketCorsCommand)
				return { CORSRules: [{ AllowedMethods: ['PUT'], AllowedOrigins: ['*'] }] };
			if (command instanceof GetObjectLockConfigurationCommand)
				return { ObjectLockConfiguration: { ObjectLockEnabled: 'Enabled' } };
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
