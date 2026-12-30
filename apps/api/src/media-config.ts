import { infomaniakGenevaOrigins } from '@clinks/domain/storage';
import { S3Client } from '@aws-sdk/client-s3';
import { z } from 'zod';
import { MediaStore } from './adapters/media/s3.ts';

const settings = z.object({
	MEDIA_S3_BUCKET: z.string().min(1),
	MEDIA_S3_ENDPOINT: z.url(),
	MEDIA_S3_REGION: z.string().min(1),
	MEDIA_S3_ACCESS_KEY: z.string().min(1),
	MEDIA_S3_SECRET_KEY: z.string().min(1),
	MEDIA_QUOTA_BYTES: z.coerce
		.number()
		.int()
		.positive()
		.safe()
		.default(5 * 1024 ** 3),
});
export function loadMediaStore(env: NodeJS.ProcessEnv) {
	const mediaPostgres = env.MEDIA_POSTGRES === 'true';
	if (!env.MEDIA_S3_BUCKET)
		return mediaPostgres
			? { mediaPostgres, mediaQuotaBytes: settings.shape.MEDIA_QUOTA_BYTES.parse(env.MEDIA_QUOTA_BYTES) }
			: {};
	const c = settings.parse(env);
	const endpoint = new URL(c.MEDIA_S3_ENDPOINT);
	const local = env.NODE_ENV !== 'production' && ['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname);
	const swiss =
		infomaniakGenevaOrigins.has(endpoint.origin) ||
		(endpoint.origin === 'https://s3.pub1.infomaniak.cloud' && c.MEDIA_S3_REGION === 'dc3-a');
	if (
		(!local && !swiss) ||
		endpoint.pathname !== '/' ||
		endpoint.username ||
		endpoint.password ||
		endpoint.search ||
		endpoint.hash ||
		c.MEDIA_S3_BUCKET === env.S3_BUCKET
	)
		throw Error('Use a dedicated private media bucket in the approved Swiss region');
	const client = new S3Client({
		endpoint: endpoint.origin,
		region: c.MEDIA_S3_REGION,
		forcePathStyle: true,
		credentials: { accessKeyId: c.MEDIA_S3_ACCESS_KEY, secretAccessKey: c.MEDIA_S3_SECRET_KEY },
		requestChecksumCalculation: 'WHEN_REQUIRED',
	});
	return {
		mediaPostgres,
		mediaStorage: new MediaStore(client, c.MEDIA_S3_BUCKET),
		mediaQuotaBytes: c.MEDIA_QUOTA_BYTES,
	};
}
