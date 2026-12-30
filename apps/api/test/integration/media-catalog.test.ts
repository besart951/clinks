import { S3Client } from '@aws-sdk/client-s3';
import { expect, it, beforeAll, afterAll, vi } from 'vitest';
import { emptyLibrarySettings } from '@clinks/contracts/media-settings';
import { newEditorialDraft } from '@clinks/contracts/media-editorial';
import { MediaStore } from '../../src/adapters/media/s3.ts';
import { uuid } from '../../src/crypto.ts';
import { startApi, type Api } from './harness.ts';
let api: Api;
const storage = new MediaStore(new S3Client({ region: 'test' }), 'test-media');
beforeAll(async () => {
	vi.spyOn(storage, 'renditionBytes').mockResolvedValue(new Uint8Array([1, 2, 3]));
	api = await startApi(undefined, { mediaStorage: storage });
});
afterAll(async () => {
	await api?.stop();
	storage.client.destroy();
});
it('keeps public catalog, free playback and listed previews independent of drafts, other workspaces and withdrawal', async () => {
	const owner = await api.administrator('catalog-owner@example.test', 'Praxis Katalog'),
		tenantId = owner.tenantId;
	const other = await api.administrator('catalog-other@example.test', 'Praxis B'),
		scope = 'physio';
	const staff = (method: 'PUT' | 'POST', p: string, body: object) =>
		owner.browser.call(method, p, { token: owner.token, body });
	const base = '/public/media/' + tenantId + '/physio',
		root = base + '/catalog',
		e = '/media/physio/editorial';
	const guest = api.client(),
		get = (p: string) => guest.call('GET', p);
	expect((await get(root)).status).toBe(404);
	const category = uuid(),
		privateCategory = uuid();
	const settings = {
		...emptyLibrarySettings(),
		publicCatalog: true,
		categories: [
			{ id: category, name: 'Sichtbar', archived: false, filterable: true },
			{ id: privateCategory, name: 'Privat', archived: false, filterable: true },
		],
	};
	expect((await staff('PUT', '/media/physio/settings', settings)).status).toBe(200);
	const library = await api.owner
		.selectFrom('mediaLibraries')
		.select('id')
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.executeTakeFirstOrThrow();
	async function video(title: string, list: boolean, free: boolean, trailerVersionId: string | null = null) {
		const assetId = uuid(),
			id = uuid();
		await api.owner.insertInto('mediaAssets').values({ id: assetId, libraryId: library.id, tenantId, scope }).execute();
		await api.owner
			.insertInto('mediaVersions')
			.values({ id, assetId, tenantId, scope, title, language: 'de-CH', durationSeconds: 12 })
			.execute();
		await api.owner
			.insertInto('auth.mediaSources')
			.values({ id, tenantId, scope, provider: 'ch-s3-hls', providerRef: 'synthetic/' + id + '/' })
			.execute();
		const draft = {
			...newEditorialDraft(title, id),
			publicListing: list,
			freePlayback: free,
			instructions: 'Inhalt ' + title,
			translations: {
				fr: {
					title: list ? 'Exercice' : 'Privé',
					instructions: 'Contenu ' + title,
					fields: { bodyRegion: 'Confidentiel' },
				},
			},
			categories: [list ? category : privateCategory],
			trailerVersionId,
		};
		expect((await staff('PUT', e + '/video/' + assetId, { draft, revision: 0 })).status).toBe(200);
		const published = await staff('POST', e + '/video/' + assetId + '/publish', { revision: 1 });
		expect(published.status).toBe(200);
		return { assetId, id: published.body.currentVersionId as string, source: id };
	}
	const free = await video('Übung Sitz', true, true),
		paid = await video('Übung Stand', true, false, free.id),
		internal = await video('Teamschulung', false, true);
	const playlistId = uuid(),
		d = {
			...newEditorialDraft('Tagesplan'),
			publicListing: true,
			freePlayback: true,
			entries: [free, paid, internal].map((v) => ({ mediaVersionId: v.id, repetitions: 2, pauseSeconds: 3 })),
		};
	await staff('PUT', e + '/playlist/' + playlistId, { draft: d, revision: 0 });
	const playlist = (await staff('POST', e + '/playlist/' + playlistId + '/publish', { revision: 1 })).body
		.currentVersionId;
	const result = await get(root);
	expect(result.status).toBe(200);
	expect(result.body.items).toHaveLength(3);
	expect(result.body.categories).toEqual([{ id: category, name: 'Sichtbar' }]);
	expect(result.body.languages).toEqual(['de-CH']);
	expect(JSON.stringify(result.body)).not.toContain('Inhalt');
	expect(JSON.stringify(result.body)).not.toMatch(/Contenu|Confidentiel|Privé/);
	expect((await get(root + '?q=exercice')).body.items).toHaveLength(2);
	expect(JSON.stringify(result.body)).not.toContain(internal.id);
	expect(
		(await get(root + '?q=Sitz&language=de-CH&category=' + category)).body.items.map((i: { id: string }) => i.id),
	).toEqual([free.id]);
	expect((await get(root + '?category=' + privateCategory)).body.items).toEqual([]);
	const protectedDetail = (await get(root + '/video/' + paid.id)).body;
	const poster = await api.app.request(root + '/video/' + paid.id + '/poster');
	expect(poster.status).toBe(200);
	expect(poster.headers.get('content-type')).toBe('image/jpeg');
	expect(poster.headers.get('cache-control')).toBe('no-store');
	expect(new Uint8Array(await poster.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
	expect(storage.renditionBytes).toHaveBeenCalledWith('synthetic/' + paid.source + '/poster.jpg');
	expect(protectedDetail.clips).toEqual([]);
	expect(protectedDetail.instructions).toBe('');
	expect(protectedDetail.translations.fr).toEqual({ title: 'Exercice', instructions: '' });
	expect(protectedDetail.trailer.translations.fr.instructions).toBe('Contenu Übung Sitz');
	expect(protectedDetail.trailer.versionId).toBe(free.id);
	expect((await get(root + '/video/' + internal.id)).status).toBe(404);
	expect((await get(root.replace(tenantId, other.tenantId))).status).toBe(404);
	expect((await get(root.replace('physio', 'spitex'))).status).toBe(404);
	const detail = (await get(root + '/playlist/' + playlist)).body;
	expect(detail.restrictedEntries).toBe(2);
	expect(detail.durationSeconds).toBe(81);
	expect(detail.clips).toEqual([
		{
			entryId: expect.any(String),
			versionId: free.id,
			title: 'Übung Sitz',
			translations: { fr: { title: 'Exercice', instructions: 'Contenu Übung Sitz' } },
			instructions: 'Inhalt Übung Sitz',
			repetitions: 2,
			pauseSeconds: 3,
		},
	]);
	const allow = await guest.call('POST', base + '/play', { body: { versionId: free.id } });
	expect(allow.status).toBe(200);
	expect(
		(await guest.call('POST', base + '/play', { body: { versionId: paid.id, playlistVersionId: playlist } })).status,
	).not.toBe(200);
	await staff('PUT', e + '/video/' + free.assetId + '/blocked', { blocked: true, revision: 2 });
	expect((await get(root + '/video/' + free.id)).status).toBe(404);
	expect((await get(root + '/video/' + free.id + '/poster')).status).toBe(404);
	expect((await get(root + '/video/' + paid.id)).body.trailer).toBeNull();
	expect((await get(root + '/playlist/' + playlist)).body.clips).toEqual([]);
	await staff('PUT', '/media/physio/settings', { ...settings, publicCatalog: false, revision: 1 });
	expect((await get(root)).status).toBe(404);
	expect((await get(root + '/video/' + paid.id)).status).toBe(404);
});
