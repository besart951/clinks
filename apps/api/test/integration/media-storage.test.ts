import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { S3Client } from '@aws-sdk/client-s3';
import { sql } from 'kysely';
import { inScope } from '@clinks/db/scope';
import { it, expect, vi } from 'vitest';
import { uuid } from '../../src/crypto.ts';
import { MediaStore } from '../../src/adapters/media/s3.ts';
import { fileEncoder } from '../../src/adapters/media/rendition.ts';
import { runMediaJobs } from '../../src/services/media/worker.ts';
import { runCopies } from '../../src/services/media/copies.ts';
import { startApi } from './harness.ts';

async function encode(folder: string) {
	expect((await readFile(join(folder, 'original'))).toString()).toBe('example');
	for (const [name, body] of Object.entries({
		'index.m3u8': '#EXTM3U\nlow.m3u8',
		'low.m3u8': '#EXTM3U\nlow-00000.ts',
		'low-00000.ts': 'data',
		'poster.jpg': 'image',
	}))
		await writeFile(join(folder, name), body);
	return 4;
}
it('uploads in Postgres without S3, rejects corrupt data and isolates versions', async () => {
	const api = await startApi(undefined, { mediaPostgres: true });
	try {
		const a = await api.administrator('pg@example.test', 'Practice');
		const b = await api.administrator('pg-other@example.test', 'Other');
		const call = (method: string, path: string, body?: unknown) =>
			a.browser.call(method, '/media/physio/' + path, { token: a.token, body });
		const id = uuid();
		const root = 'uploads/' + id;
		const input = { id, sizeBytes: 7, title: 'Demo', mime: 'video/mp4', language: 'de-CH' };
		expect((await call('PUT', 'storage', { target: 's3' })).status).toBe(503);
		expect((await call('POST', 'uploads', input)).status).toBe(200);
		const checksum = createHash('sha256').update('example').digest('base64');
		const part = root + '/parts/1';
		expect((await call('POST', part, { checksum })).body.url).toBeNull();
		expect((await call('PUT', part, new Blob(['invalid']))).status).toBe(409);
		expect((await call('POST', root + '/finish')).status).toBe(409);
		expect((await call('PUT', part, new Blob(['example']))).status).toBe(204);
		expect((await call('POST', 'uploads', input)).body.receivedParts).toEqual([{ n: 1, checksum }]);
		expect((await call('POST', root + '/finish')).status).toBe(200);
		await runMediaJobs(api.media, fileEncoder(encode));
		await runMediaJobs(api.media, fileEncoder(encode));
		const result = await call('GET', 'storage');
		expect(result.body).toMatchObject({
			active: 'postgres',
			versions: [{ id, source: 'postgres', originalBytes: null }],
		});
		expect(result.body.versions[0].files).toHaveLength(4);
		expect((await b.browser.call('GET', '/media/physio/storage', { token: b.token })).body.versions).toEqual([]);
		await inScope(api.db, { tenantId: b.tenantId, userId: null }, async (tx) => {
			for (const table of ['media_blocks', 'media_copies', 'media_targets']) {
				expect(
					(await sql`select id from ${sql.table('auth.' + table)} where tenant_id=${a.tenantId}`.execute(tx)).rows,
				).toEqual([]);
			}
		});
	} finally {
		await api.stop();
	}
});
it.each(['postgres', 's3'] as const)('copies from %s, recovers a failed job and keeps the source', async (source) => {
	const store = new MediaStore(new S3Client({ region: 'test' }), 'fake');
	const objects = new Map<string, Uint8Array<ArrayBuffer>>();
	vi.spyOn(store, 'check').mockResolvedValue();
	vi.spyOn(store, 'list').mockImplementation(async (prefix) =>
		[...objects]
			.filter(([key]) => key.startsWith(prefix))
			.map(([key, bytes]) => ({ name: key.slice(prefix.length), size: bytes.length })),
	);
	vi.spyOn(store, 'renditionBytes').mockImplementation(async (key) => objects.get(key)!);
	vi.spyOn(store, 'write').mockImplementation(async (key, bytes) => {
		objects.set(key, Uint8Array.from(bytes));
	});
	const api = await startApi(undefined, { mediaPostgres: true, mediaStorage: store });
	try {
		const a = await api.administrator(source + '@example.test', 'Copy');
		const call = (method: string, body?: unknown) =>
			a.browser.call(method, '/media/physio/storage' + (method === 'POST' ? '/copies' : ''), { token: a.token, body });
		const tenantId = a.tenantId,
			scope = 'physio',
			id = uuid(),
			assetId = uuid();
		const target = source === 'postgres' ? 's3' : 'postgres';
		if (source === 'postgres') {
			const upload = uuid();
			await call('PUT', { target: 'postgres' });
			const path = '/media/physio/uploads';
			const opened = await a.browser.call('POST', path, {
				token: a.token,
				body: { id: upload, sizeBytes: 7, title: 'Pending', mime: 'video/mp4', language: 'de-CH' },
			});
			expect(opened.status).toBe(200);
			await call('PUT', { target: 's3' });
			const checksum = createHash('sha256').update('example').digest('base64');
			const part = await a.browser.call('POST', path + '/' + upload + '/parts/1', {
				token: a.token,
				body: { checksum },
			});
			expect(part.body.url).toBeNull();
		}

		expect((await call('PUT', { target })).body.active).toBe(target);
		expect((await a.browser.call('GET', '/media/spitex/storage', { token: a.token })).body.active).toBe('s3');
		const lib = await api.owner
			.selectFrom('mediaLibraries')
			.select('id')
			.where('tenantId', '=', tenantId)
			.where('scope', '=', scope)
			.executeTakeFirstOrThrow();
		await api.owner.insertInto('mediaAssets').values({ id: assetId, tenantId, scope, libraryId: lib.id }).execute();
		await api.owner
			.insertInto('mediaVersions')
			.values({ id, tenantId, scope, assetId, title: 'Copy', language: 'de-CH', durationSeconds: 1 })
			.execute();
		const prefix = 'renditions/' + tenantId + '/' + scope + '/' + id + '/' + uuid() + '/';
		await api.owner
			.insertInto('auth.mediaSources')
			.values({ id, tenantId, scope, provider: 'ch-' + source + '-hls', providerRef: prefix })
			.execute();
		const backend = api.media;
		const { selectStore, readRendition } = await import('../../src/services/media/stores.ts');
		const area = { tenantId, scope } as const;
		const primary = selectStore(backend, area, source);
		const write = (name: string, value: string) =>
			primary.write(prefix + name, new TextEncoder().encode(value), 'video/mp2t');
		await write('index.m3u8', '#EXTM3U\nlow-00000.ts');
		await write('poster.jpg', 'jpg');
		await write('other.ts', 'other');
		const queue = () => call('POST', { target, id });
		const outsider = await api.administrator('external-' + source + '@example.test', 'Other');
		expect(
			(
				await outsider.browser.call('POST', '/media/physio/storage/copies', {
					token: outsider.token,
					body: { target, id },
				})
			).status,
		).toBe(404);
		await Promise.all([queue(), queue()]);
		await runCopies(backend);
		expect((await call('GET')).body.versions[0].status).toBe('failed');
		await write('low-00000.ts', 'segment');
		await queue();
		await runCopies(backend);
		const v = (await call('GET')).body.versions[0];
		expect(v.status).toBe('ready');
		expect(v.files.every((f: { s3: number; postgres: number }) => f.s3 === f.postgres)).toBe(true);
		const key = prefix + 'low-00000.ts';
		expect(
			new TextDecoder().decode(
				await readRendition(
					{ ...backend, mediaStorage: undefined },
					area,
					{ provider: 'ch-s3-hls', mirrored: true },
					key,
				),
			),
		).toBe('segment');
		expect((await queue()).body.versions[0].status).toBe('ready');
	} finally {
		await api.stop();
		store.client.destroy();
	}
});
