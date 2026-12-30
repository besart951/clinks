import type { MediaBucket } from '../../services/ports/media-files.ts';
import {
	HeadBucketCommand,
	AbortMultipartUploadCommand,
	CompleteMultipartUploadCommand,
	CreateMultipartUploadCommand,
	DeleteObjectCommand,
	GetObjectCommand,
	HeadObjectCommand,
	ListObjectsV2Command,
	DeleteObjectsCommand,
	ListPartsCommand,
	PutObjectCommand,
	S3Client,
	UploadPartCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { completeMediaParts } from '@clinks/domain/media-parts';
import { ApiError } from '../../errors.ts';
import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { stat } from 'node:fs/promises';

const missing = (error: unknown) =>
	(error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode === 404;
export class MediaStore implements MediaBucket {
	readonly client: S3Client;
	readonly bucket: string;
	constructor(client: S3Client, bucket: string) {
		this.client = client;
		this.bucket = bucket;
	}
	async check() {
		await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }), { abortSignal: AbortSignal.timeout(4000) });
	}
	async begin(key: string, mime: string) {
		const result = await this.client.send(
			new CreateMultipartUploadCommand({
				Bucket: this.bucket,
				Key: key,
				ContentType: mime,
				ChecksumAlgorithm: 'SHA256',
			}),
		);
		if (!result.UploadId) throw new Error('Missing multipart upload');
		return result.UploadId;
	}
	async parts(key: string, uploadId: string) {
		// 1 GiB / 8 MiB = 128 parts, within a single S3 ListParts response.
		const r = await this.client.send(new ListPartsCommand({ Bucket: this.bucket, Key: key, UploadId: uploadId }));
		if (r.IsTruncated) throw new ApiError(409, 'error.conflict');
		return (r.Parts ?? []).map((p) => ({
			n: p.PartNumber!,
			bytes: p.Size!,
			tag: p.ETag!,
			checksum: p.ChecksumSHA256 ?? '',
		}));
	}
	signPart(key: string, uploadId: string, n: number, bytes: number, checksum: string) {
		return getSignedUrl(
			this.client,
			new UploadPartCommand({
				Bucket: this.bucket,
				Key: key,
				UploadId: uploadId,
				PartNumber: n,
				ContentLength: bytes,
				ChecksumSHA256: checksum,
			}),
			{
				expiresIn: 300,
				signableHeaders: new Set(['content-length']),
				unhoistableHeaders: new Set(['x-amz-checksum-sha256']),
			},
		);
	}
	async completed(key: string, bytes: number) {
		try {
			const head = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
			if (head.ContentLength !== bytes) throw new ApiError(409, 'error.conflict');
			return true;
		} catch (e) {
			if (!missing(e)) throw e;
			return false;
		}
	}
	async received(key: string, uploadId: string, bytes: number, checksums: Record<string, string>) {
		try {
			return (await this.parts(key, uploadId)).map((p) => ({ n: p.n, checksum: p.checksum || checksums[p.n] || '' }));
		} catch (e) {
			// Storage may have committed before the API transaction or its response was lost.
			if (!missing(e) || !(await this.completed(key, bytes))) throw e;
			return Object.entries(checksums).map(([n, checksum]) => ({ n: Number(n), checksum }));
		}
	}
	async finish(key: string, uploadId: string, bytes: number, checksums: Record<string, string>) {
		if (await this.completed(key, bytes)) return;
		const parts = await this.parts(key, uploadId);
		// A compatible bucket can omit the echoed checksum. The signed part
		// still carries the checksum we registered before issuing its URL.
		const verified = parts.map((part) => ({ ...part, checksum: part.checksum || checksums[part.n] }));
		if (!completeMediaParts(bytes, checksums, verified)) throw new ApiError(409, 'error.conflict');
		await this.client.send(
			new CompleteMultipartUploadCommand({
				Bucket: this.bucket,
				Key: key,
				UploadId: uploadId,
				MultipartUpload: {
					Parts: parts.map((p) => ({ PartNumber: p.n, ETag: p.tag, ChecksumSHA256: checksums[p.n] })),
				},
			}),
		);
	}
	async abort(key: string, uploadId: string) {
		try {
			await this.client.send(new AbortMultipartUploadCommand({ Bucket: this.bucket, Key: key, UploadId: uploadId }));
		} catch (e) {
			if (!missing(e)) throw e;
		}
	}
	async remove(key: string) {
		await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
	}
	async removeRendition(prefix: string) {
		if (!/^renditions\/[0-9a-f-]{36}\/(physio|spitex)\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/$/u.test(prefix))
			throw Error('Invalid rendition prefix');
		for (;;) {
			const result = await this.client.send(
				new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, MaxKeys: 1000 }),
			);
			const objects = (result.Contents ?? []).flatMap((x) => (x.Key ? [{ Key: x.Key }] : []));
			if (!objects.length) return;
			const deleted = await this.client.send(
				new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: objects } }),
			);
			if (deleted.Errors?.length) throw Error('Media cleanup failed');
			if (!result.IsTruncated) return;
		}
	}
	async list(prefix: string) {
		const files: { name: string; size: number }[] = [];
		let token: string | undefined;
		do {
			const r = await this.client.send(
				new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, ContinuationToken: token }),
			);
			for (const file of r.Contents ?? [])
				if (file.Key?.startsWith(prefix)) files.push({ name: file.Key.slice(prefix.length), size: file.Size ?? 0 });
			token = r.NextContinuationToken;
		} while (token);
		return files.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
	}
	async write(key: string, bytes: Uint8Array, contentType: string) {
		await this.client.send(
			new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: bytes, ContentType: contentType }),
		);
	}
	async renditionBytes(key: string): Promise<Uint8Array<ArrayBuffer>> {
		const response = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
		if (!response.Body) throw new ApiError(404, 'error.ws.not_found');
		const stream = response.Body as Readable;
		if (!response.ContentLength || response.ContentLength > 4 * 1024 * 1024) {
			stream.destroy();
			throw new ApiError(502, 'error.ws.unavailable');
		}
		return Uint8Array.from(await response.Body.transformToByteArray());
	}
	async toFile(key: string, path: string) {
		const obj = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
		if (!obj.Body) throw new Error('Missing source');
		await pipeline(obj.Body as Readable, createWriteStream(path, { flags: 'wx' }));
	}
	async fromFile(key: string, path: string, contentType: string) {
		await this.client.send(
			new PutObjectCommand({
				Bucket: this.bucket,
				Key: key,
				ContentLength: (await stat(path)).size,
				ContentType: contentType,
				Body: createReadStream(path),
			}),
		);
	}
}
