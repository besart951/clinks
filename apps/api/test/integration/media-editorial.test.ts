import { beforeAll, afterAll, it, expect } from 'vitest';
import { inScope } from '@clinks/db/scope';
import { newEditorialDraft, type EditorialDetails } from '@clinks/contracts/media-editorial';
import { uuid } from '../../src/crypto.ts';
import { readPublishedCaptions } from '../../src/services/media/editorial-reads.ts';
import { startApi, type Api } from './harness.ts';
let api: Api;
beforeAll(async () => {
	api = await startApi();
});
afterAll(async () => {
	await api?.stop();
});
it('pins independent video and playlist revisions, checks editorial roles and blocks all revisions together', async () => {
	const owner = await api.administrator('video-review@example.test', 'Übungspraxis');
	const other = await api.administrator('video-neighbour@example.test', 'Zweite Praxis');
	const editor = await api.member(owner, 'video-draft@example.test', ['physio.media.edit']);
	const reviewer = await api.member(owner, 'video-reviewer@example.test', ['physio.media.publish']);
	const { tenantId } = owner,
		scope = 'physio';
	const lib = await api.owner
		.selectFrom('mediaLibraries')
		.select('id')
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.executeTakeFirstOrThrow();
	const assetId = uuid(),
		sourceId = uuid(),
		playlistId = uuid();
	await api.owner.insertInto('mediaAssets').values({ id: assetId, libraryId: lib.id, tenantId, scope }).execute();
	await api.owner
		.insertInto('mediaVersions')
		.values({ id: sourceId, assetId, tenantId, scope, title: 'Quelle', language: 'de-CH', durationSeconds: 13 })
		.execute();
	const root = '/media/physio/editorial';
	const video = root + '/video/' + assetId,
		playlist = root + '/playlist/' + playlistId;
	const call = (method: 'GET' | 'POST' | 'PUT', path: string, body?: object, token = owner.token) =>
		api.client().call(method, path, { token, body });
	const save = (p: string, revision: number, draft: EditorialDetails, token = editor.token) =>
		call('PUT', p, { revision, draft }, token);
	const publish = (p: string, revision: number, token = reviewer.token) =>
		call('POST', p + '/publish', { revision }, token);
	const first = {
		...newEditorialDraft('Anleitung 1', sourceId),
		cover: 'data:image/jpeg;base64,/9j/AA==',
		fields: { bodyRegion: 'Hand, Schulter' },
		translations: { fr: { title: 'Exercice', instructions: 'Lever la main', fields: { bodyRegion: 'Main' } } },
		publicListing: true,
		personalEligible: true,
		captions: 'WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nAnleitung eins',
	};
	expect((await save(video, 0, { ...first, cover: 'data:image/svg+xml;base64,AA==' })).status).toBe(400);
	expect((await save(video, 0, { ...first, cover: first.cover + 'A'.repeat(48000) })).status).toBe(400);
	expect((await save(video, 0, { ...first, sourceVersionId: uuid() })).status).toBe(400);
	expect((await save(video, 0, { ...first, fields: { trainingTopic: 'falsch' } })).status).toBe(400);
	expect((await save(video, 0, first, reviewer.token)).status).toBe(403);
	const pendingPlan = root + '/playlist/' + uuid();
	const another = uuid();
	const waiting = {
		...newEditorialDraft('Upload'),
		entries: [sourceId, another].map((mediaVersionId) => ({
			entryId: uuid(),
			pendingTitle: 'Upload',
			mediaVersionId,
			repetitions: 1,
			pauseSeconds: 0,
		})),
	};
	expect((await save(pendingPlan, 0, waiting)).status).toBe(200);
	expect((await publish(pendingPlan, 1)).status).toBe(403);
	expect((await publish(pendingPlan, 1, owner.token)).status).toBe(400);
	expect((await call('GET', video)).status).toBe(404);
	// Retrying with a ready source twice produces one video and two independent entries.
	const fresh = uuid();
	await api.owner.insertInto('mediaAssets').values({ id: fresh, libraryId: lib.id, tenantId, scope }).execute();
	await api.owner
		.insertInto('mediaVersions')
		.values({
			id: another,
			assetId: fresh,
			tenantId,
			scope,
			title: 'Neue Aufnahme',
			language: 'de-CH',
			durationSeconds: 18,
		})
		.execute();
	const ready = waiting.entries.map((entry, i) => ({ ...entry, mediaVersionId: another, repetitions: i + 1 }));
	expect((await save(pendingPlan, 1, { ...waiting, entries: ready })).status).toBe(200);
	const released = await publish(pendingPlan, 2, owner.token);
	expect(released.status).toBe(200);
	const uploaded = (await call('GET', root + '/video/' + fresh)).body.currentVersionId;
	expect(uploaded).toBeTruthy();
	expect(uploaded).not.toBe(another);
	expect(released.body.draft.entries).toEqual(
		ready.map((e) => ({
			entryId: e.entryId,
			mediaVersionId: uploaded,
			repetitions: e.repetitions,
			pauseSeconds: 0,
		})),
	);
	expect((await publish(pendingPlan, 2, owner.token)).status).toBe(409);
	expect((await save(video, 0, first)).status).toBe(200);
	expect((await publish(video, 1, editor.token)).status).toBe(403);
	const pub = await publish(video, 1);
	expect(pub.status).toBe(200);
	const v1 = pub.body.currentVersionId;
	const editingUser = await api.owner
		.selectFrom('users')
		.select('id')
		.where('email', '=', 'video-draft@example.test')
		.executeTakeFirstOrThrow();
	await expect(
		inScope(api.db, { tenantId, userId: editingUser.id }, (tx) =>
			tx.updateTable('mediaEditorialAssets').set({ blocked: true }).where('id', '=', assetId).execute(),
		),
	).rejects.toMatchObject({ code: '42501' });

	expect((await publish(video, 1)).status).toBe(409);
	const second = { ...first, title: 'Anleitung 2', captions: '' };
	expect((await save(video, 2, second)).status).toBe(200);
	const v2 = (await publish(video, 3)).body.currentVersionId;
	expect(v2).not.toBe(v1);
	const bundle = {
		...newEditorialDraft('Plan'),
		publicListing: true,
		freePlayback: true,
		entries: [
			{ mediaVersionId: v1, repetitions: 3, pauseSeconds: 40 },
			{ mediaVersionId: v2, repetitions: 2, pauseSeconds: 12 },
		],
	};
	expect((await save(playlist, 0, { ...bundle, trailerVersionId: v1 })).status).toBe(400);
	expect((await save(playlist, 0, bundle)).status).toBe(200);
	const listVersion = (await publish(playlist, 1)).body.currentVersionId;
	const pinned = await api.owner
		.selectFrom('mediaPlaylistEntries')
		.select(['mediaVersionId', 'repetitions', 'pauseSeconds'])
		.where('playlistVersionId', '=', listVersion)
		.orderBy('position')
		.execute();
	expect(pinned).toEqual(bundle.entries);
	const index = (await call('GET', root)).body;
	expect(index.regions).toEqual(['Hand', 'Main', 'Schulter']);
	expect((await call('GET', video)).body.draft.translations).toEqual(first.translations);
	expect(index.sources.map((s: { id: string }) => s.id).sort()).toEqual([sourceId, another].sort());
	expect(index.published.find((p: { id: string }) => p.id === v1).draft).toMatchObject({
		title: first.title,
		cover: first.cover,
		sourceVersionId: sourceId,
	});
	expect(index.records.find((r: { id: string }) => r.id === playlistId).count).toBe(2);
	expect(index.published.find((p: { id: string }) => p.id === v2).draft.title).toBe(second.title);
	expect((await call('GET', root, undefined, other.token)).body.published).toEqual([]);
	expect((await call('GET', '/media/spitex/editorial')).body.published).toEqual([]);
	const captions = () =>
		inScope(api.db, { tenantId, userId: null }, (tx) => readPublishedCaptions(tx, tenantId, scope, v1));
	expect(await captions()).toBe(first.captions);
	expect((await call('GET', video + '/affected-plans')).body.count).toBe(0);
	expect((await call('PUT', video + '/blocked', { revision: 4, blocked: true })).body.blocked).toBe(true);
	expect(await captions()).toBeNull();
	expect((await publish(playlist, 2)).status).toBe(400);
	const unaffected = await api.owner
		.selectFrom('mediaPlaylistVersions')
		.select('details')
		.where('id', '=', listVersion)
		.executeTakeFirstOrThrow();
	expect(unaffected.details).toEqual({
		...bundle,
		entries: bundle.entries.map((e) => ({ ...e, entryId: expect.any(String) })),
	});
});
