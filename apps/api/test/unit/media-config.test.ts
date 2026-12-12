import { expect, it } from 'vitest';
import { loadMediaStore } from '../../src/media-config.ts';

const config = {
	NODE_ENV: 'production',
	S3_BUCKET: 'documents',
	MEDIA_S3_BUCKET: 'media',
	MEDIA_S3_ACCESS_KEY: 'fixture',
	MEDIA_S3_SECRET_KEY: 'fixture',
	MEDIA_S3_REGION: 'us-east-1',
};

it.each(['s3.gva1.infomaniak.cloud', 's3.gva2.infomaniak.cloud', 's3.pub1.infomaniak.cloud'])(
	'signs multipart uploads against the configured Geneva origin %s',
	async (host) => {
		const { mediaStorage } = loadMediaStore({
			...config,
			MEDIA_S3_ENDPOINT: 'https://' + host,
			MEDIA_S3_REGION: host.startsWith('s3.pub1.') ? 'dc3-a' : config.MEDIA_S3_REGION,
		});
		const signed = new URL(await mediaStorage!.signPart('clip', 'upload', 1, 3, 'checksum'));
		expect(signed.origin).toBe('https://' + host);
		expect(signed.pathname).toBe('/media/clip');
	},
);

it.each([
	{ MEDIA_S3_ENDPOINT: 'http://s3.gva1.infomaniak.cloud' },
	{ MEDIA_S3_ENDPOINT: 'https://s3.gva1.infomaniak.cloud.example.org' },
	{ MEDIA_S3_ENDPOINT: 'https://s3.gva2.infomaniak.cloud/path' },
	{ MEDIA_S3_ENDPOINT: 'https://s3.gva1.infomaniak.cloud', MEDIA_S3_BUCKET: 'documents' },
])('rejects invalid production origin or bucket %o', (override) => {
	expect(() => loadMediaStore({ ...config, ...override })).toThrow();
});

it('enables database-only media without S3 credentials and validates the quota', () => {
	expect(loadMediaStore({ MEDIA_POSTGRES: 'true', MEDIA_QUOTA_BYTES: '200' })).toEqual({
		mediaPostgres: true,
		mediaQuotaBytes: 200,
	});
	expect(() => loadMediaStore({ MEDIA_POSTGRES: 'true', MEDIA_QUOTA_BYTES: '0' })).toThrow();
	expect(loadMediaStore({})).toEqual({});
});
