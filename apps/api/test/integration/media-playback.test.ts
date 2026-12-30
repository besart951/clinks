import { playbackSession } from '@clinks/contracts/media-playback';
import { inScope } from '@clinks/db/scope';
import { S3Client } from '@aws-sdk/client-s3';
import { sql } from 'kysely';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { hashSecret, uuid, randomToken } from '../../src/crypto.ts';
import { MediaStore } from '../../src/adapters/media/s3.ts';
import { startApi, type Api } from './harness.ts';
let api: Api;
const store = new MediaStore(new S3Client({ region: 'test' }), 'synthetic');
const read = vi.spyOn(store, 'renditionBytes').mockResolvedValue(new TextEncoder().encode('synthetic'));
beforeAll(async () => {
	api = await startApi(undefined, { mediaStorage: store });
});
afterAll(async () => {
	await api?.stop();
	store.client.destroy();
});
it.each(['physio', 'spitex'] as const)('checks every warm and cold request for %s', async (scope) => {
	const { tenantId, token: staff } = await api.administrator(scope + '-play@example.test', 'Medientest');
	const src = uuid(),
		asset = uuid(),
		version = uuid();
	const lib = await api.owner
		.selectFrom('mediaLibraries')
		.select('id')
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.executeTakeFirstOrThrow();
	await api.owner.insertInto('mediaAssets').values({ id: asset, tenantId, scope, libraryId: lib.id }).execute();
	await api.owner
		.insertInto('mediaVersions')
		.values(
			[src, version].map((id) => ({
				id,
				tenantId,
				scope,
				assetId: asset,
				title: 'Demo',
				language: 'de-CH',
				durationSeconds: 10,
			})),
		)
		.execute();
	await api.owner
		.insertInto('auth.mediaSources')
		.values({
			id: src,
			tenantId,
			scope,
			provider: 'ch-s3-hls',
			providerRef: 'renditions/' + tenantId + '/' + scope + '/' + src + '/' + uuid() + '/',
		})
		.execute();
	await sql`INSERT INTO media_library_settings (id,tenant_id,scope,display_name,internal_library,public_catalog,personal_assignments,sales,min_days,default_days,max_days)
 VALUES (${lib.id},${tenantId},${scope},'Pilot',true,true,true,false,1,28,365)`.execute(api.owner);
	await sql`insert into media_version_publications(id,asset_id,source_version_id,tenant_id,scope,details,public_listing,free_playback,personal_eligible,package_eligible)
 values(${version},${asset},${src},${tenantId},${scope},'{"captions":"WEBVTT"}',true,true,true,false)`.execute(
		api.owner,
	);
	await sql`insert into media_editorial_assets(id,tenant_id,scope,draft) values(${asset},${tenantId},${scope},'{}')`.execute(
		api.owner,
	);
	const publish = (patch: { blocked?: boolean; currentVersionId?: string }) =>
		inScope(api.db, { tenantId, userId: null }, (tx) =>
			tx.updateTable('mediaEditorialAssets').set(patch).where('id', '=', asset).execute(),
		);
	await publish({ currentVersionId: version });
	const preview = '/media/' + scope + '/editorial/preview/' + src + '/';
	const auth = { headers: { Authorization: 'Bearer ' + staff } };
	expect((await api.app.request(preview + 'index.m3u8')).status).toBe(401);
	expect((await api.app.request(preview + 'index.m3u8', auth)).status).toBe(200);
	expect((await api.app.request(preview + 'low-00000.ts', auth)).status).toBe(200);
	expect((await api.app.request(preview + 'other.txt', auth)).status).toBe(400);
	expect((await api.app.request(preview.replace(src, version) + 'index.m3u8', auth)).status).toBe(404);
	const root = '/public/media/' + tenantId + '/' + scope + '/play';
	const issue = (cookie?: string) =>
		api.app.request(root, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'X-Clinks-Client': 'web',
				...(cookie ? { Cookie: 'clinks_media_viewer=' + cookie } : {}),
			},
			body: JSON.stringify({ versionId: version }),
		});
	const session = await issue();
	expect(session.status).toBe(200);
	const { path, hasCaptions } = playbackSession.parse(await session.json());
	expect(hasCaptions).toBe(true);
	const readBefore = read.mock.calls.length;
	for (const file of ['index.m3u8', 'low.m3u8', 'low-00000.ts', 'poster.jpg', 'captions.vtt', 'low-00000.ts']) {
		const res = await api.app.request(path + file);
		expect(res.status).toBe(200);
		expect(res.headers.get('cache-control')).toBe('private, no-store');
	}
	expect(read.mock.calls.length - readBefore).toBe(4);
	expect((await api.app.request(path.replace(tenantId, uuid()) + 'index.m3u8')).status).toBe(403);
	expect(
		(
			await api.app.request(
				path.replace('/' + scope + '/', scope === 'physio' ? '/spitex/' : '/physio/') + 'low-00000.ts',
			)
		).status,
	).toBe(403);
	if (scope === 'physio') {
		const viewer = uuid(),
			token = randomToken();
		await sql`insert into auth.media_viewers(id,tenant_id,scope,email,verified_at) values(${viewer},${tenantId},${scope},'viewer@example.test',now())`.execute(
			api.owner,
		);
		await sql`insert into auth.media_viewer_sessions(tenant_id,scope,viewer_id,digest,expires_at) values(${tenantId},${scope},${viewer},${hashSecret(token)},now()+interval '1 hour')`.execute(
			api.owner,
		);
		const personal = await issue(token);
		expect(personal.status).toBe(200);
		const base = playbackSession.parse(await personal.json()).path;
		const own = base + 'low-00000.ts';
		const Cookie = 'clinks_media_viewer=' + token;
		for (const file of ['original', 'video.mp4', 'original.webm']) {
			expect((await api.app.request(base + file, { headers: { Cookie } })).status).toBe(400);
		}
		for (const file of ['index.m3u8', 'low-00000.ts']) {
			for (const headers of [
				{ Cookie, 'Sec-Fetch-Mode': 'navigate' },
				{ Cookie, 'Sec-Fetch-Dest': 'document' },
				{ Cookie, 'Sec-Fetch-Dest': 'iframe' },
			]) {
				expect((await api.app.request(base + file, { headers })).status).toBe(403);
			}
			for (const dest of ['video', 'empty']) {
				const response = await api.app.request(base + file, { headers: { Cookie, 'Sec-Fetch-Dest': dest } });
				expect(response.status).toBe(200);
				expect(response.headers.get('content-disposition')).toBe('inline');
				expect(response.headers.get('cache-control')).toBe('private, no-store');
			}
		}
		expect((await api.app.request(own)).status).toBe(403);
		expect((await api.app.request(own, { headers: { Cookie: 'clinks_media_viewer=' + token } })).status).toBe(200);
		await sql`delete from auth.media_viewer_sessions where viewer_id=${viewer}`.execute(api.owner);
		expect((await api.app.request(own, { headers: { Cookie: 'clinks_media_viewer=' + token } })).status).toBe(401);
	}
	await publish({ blocked: true });
	expect((await api.app.request(preview + 'low-00000.ts', auth)).status).toBe(404);
	for (const f of ['low-00000.ts', 'poster.jpg', 'captions.vtt', 'index.m3u8'])
		expect((await api.app.request(path + f)).status).toBe(403);
	await publish({ blocked: false });
	api.clock.offset += 60000;
	const renewed = await api.app.request(path + 'renew', { method: 'POST', headers: { 'X-Clinks-Client': 'web' } });
	expect(renewed.status).toBe(200);
	const cookie = renewed.headers.get('set-cookie')!.split(';')[0];
	expect(renewed.headers.get('set-cookie')).toContain('HttpOnly');
	api.clock.offset += 61000;
	const renewHeaders = { Cookie: cookie };
	expect((await api.app.request(path + 'low-00000.ts', { headers: renewHeaders })).status).toBe(200);
	const independent = playbackSession.parse(await (await issue()).json()).path;
	expect((await api.app.request(independent + 'low-00000.ts', { headers: renewHeaders })).status).toBe(403);
	await publish({ blocked: true });
	expect((await api.app.request(preview + 'low-00000.ts', auth)).status).toBe(404);
	expect(
		(await api.app.request(path + 'renew', { method: 'POST', headers: { ...renewHeaders, 'X-Clinks-Client': 'web' } }))
			.status,
	).toBe(403);
	await publish({ blocked: false });
	api.clock.offset += 61000;
	expect((await api.app.request(path + 'low-00000.ts', { headers: renewHeaders })).status).toBe(403);
	expect((await api.app.request(path + 'low-00000.ts')).status).toBe(403);
	expect((await issue()).status).toBe(200);
});
