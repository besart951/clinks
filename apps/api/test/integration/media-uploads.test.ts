import { S3Client } from '@aws-sdk/client-s3';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { uuid } from '../../src/crypto.ts';
import { MediaStore } from '../../src/media-store.ts';
import { runMediaJobs } from '../../src/services/media/worker.ts';
import { startApi, type Api } from './harness.ts';
let api: Api;
const store = new MediaStore(new S3Client({ region: 'test' }), 'unit-test');
beforeAll(async () => {
	vi.spyOn(store, 'begin').mockResolvedValue('upload-A');
	vi.spyOn(store, 'parts').mockResolvedValue([]);
	vi.spyOn(store, 'finish').mockResolvedValue();
	vi.spyOn(store, 'remove').mockResolvedValue();
	vi.spyOn(store, 'toFile').mockImplementation(async (_, path) => {
		await writeFile(path, 'synthetic');
	});
	vi.spyOn(store, 'fromFile').mockResolvedValue();
	vi.spyOn(store, 'removeRendition').mockResolvedValue();
	api = await startApi(undefined, { mediaStorage: store, mediaQuotaBytes: 100 });
});
afterAll(async () => {
	await api?.stop();
	store.client.destroy();
});
it('reserves once across both scopes, enforces the quota concurrently, and publishes exactly once after retry', async () => {
	const a = await api.administrator('upload-editor@example.test', 'Praxis');
	const b = await api.administrator('upload-other@example.test', 'Andere Praxis');
	const path = '/media/physio/uploads';
	const input = { id: uuid(), sizeBytes: 60, title: 'Test', mime: 'video/mp4', language: 'de-CH' };
	const post = (url: string, body?: unknown) => a.browser.call('POST', url, { token: a.token, body });
	const opened = await Promise.all([post(path, input), post('/media/spitex/uploads', { ...input, id: uuid() })]);
	expect(opened.map((r) => r.status).sort()).toEqual([200, 413]);
	const i = opened.findIndex((r) => r.status === 200),
		area = i ? 'spitex' : 'physio',
		base = '/media/' + area + '/uploads',
		id = opened[i].body.id;
	const endpoint = base + '/' + id;
	expect((await post(base, { ...input, id })).body.id).toBe(id);
	expect(store.begin).toHaveBeenCalledTimes(1);
	expect((await b.browser.call('GET', endpoint, { token: b.token })).status).toBe(404);
	expect((await post(endpoint + '/finish')).body.status).toBe('queued');
	expect((await post(endpoint + '/finish')).body.status).toBe('queued');
	expect(store.finish).toHaveBeenCalledTimes(1);
	await runMediaJobs(api.db, store, async () => {
		throw Error('worker unavailable');
	});
	expect((await a.browser.call('GET', endpoint, { token: a.token })).body.failure).toBe('processing');
	expect((await post(endpoint + '/retry')).body.status).toBe('queued');
	const encode = async (dir: string) => {
		await writeFile(join(dir, 'index.m3u8'), '#EXTM3U');
		return 6;
	};
	await Promise.all([runMediaJobs(api.db, store, encode), runMediaJobs(api.db, store, encode)]);
	const ready = await a.browser.call('GET', endpoint, { token: a.token });
	expect(ready.body.status).toBe('ready');
	await runMediaJobs(api.db, store, encode);
	expect(
		await api.owner
			.selectFrom('auth.mediaUploads')
			.select(['originalRemoved', 'status'])
			.where('id', '=', id)
			.executeTakeFirst(),
	).toEqual({ originalRemoved: true, status: 'ready' });

	expect(JSON.stringify(ready.body)).not.toContain('renditions');
	expect(await api.owner.selectFrom('mediaVersions').select('id').where('id', '=', id).execute()).toEqual([{ id }]);
	expect(await api.owner.selectFrom('auth.mediaSources').select('provider').where('id', '=', id).execute()).toEqual([
		{ provider: 'ch-s3-hls' },
	]);
});

it('retires an expired unpublished upload after the module was disabled', async () => {
	const owner = await api.administrator('disabled-upload@example.test', 'Cleanup');
	const id = uuid(),
		scope = 'physio' as const;
	const root = '/media/' + scope + '/uploads';
	const post = (p: string, body?: object) => owner.browser.call('POST', p, { token: owner.token, body });
	expect(
		(await post(root, { id, sizeBytes: 10, title: 'Synthetic', mime: 'video/mp4', language: 'de-CH' })).status,
	).toBe(200);
	expect((await post(root + '/' + id + '/finish')).status).toBe(200);
	await api.owner.updateTable('tenants').set({ enabledModules: [] }).where('id', '=', owner.tenantId).execute();
	await api.owner
		.updateTable('auth.mediaUploads')
		.set({ expiresAt: new Date(Date.now() - 60000) })
		.where('id', '=', id)
		.execute();
	const abort = vi.spyOn(store, 'abort').mockResolvedValue();
	const remove = vi.spyOn(store, 'remove').mockClear().mockResolvedValue();
	await runMediaJobs(api.db, store);
	await runMediaJobs(api.db, store);
	expect(abort).toHaveBeenCalledOnce();
	expect(remove).toHaveBeenCalledOnce();
	expect(
		await api.owner
			.selectFrom('auth.mediaUploads')
			.select(['originalRemoved', 'status'])
			.where('id', '=', id)
			.executeTakeFirstOrThrow(),
	).toEqual({ originalRemoved: true, status: 'expired' });
});
