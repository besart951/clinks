import { afterAll, beforeAll, expect, it } from 'vitest';
import { sql } from 'kysely';
import { inScope, type Tx } from '@clinks/db/scope';
import type { MediaGrantCommand } from '@clinks/contracts/media-grants';
import { uuid } from '../../src/crypto.ts';
import { changeMediaGrant, mediaGrantEndForDate } from '../../src/services/media/grants.ts';
import { authorizeMediaPlayback } from '../../src/services/media/access.ts';
import { startApi, type Api } from './harness.ts';

let api: Api, tenantId: string, otherTenant: string;
const scope = 'physio' as const,
	viewerId = uuid(),
	assetId = uuid(),
	versionId = uuid(),
	playlistId = uuid(),
	playlistVersionId = uuid(),
	origin = uuid();
const now = new Date('2030-03-30T10:00:00.000Z');
function system<T>(work: (tx: Tx) => Promise<T>, tenant = tenantId) {
	return inScope(api.db, { tenantId: tenant, userId: null }, work);
}
const change = (command: MediaGrantCommand) =>
	system((tx) => changeMediaGrant(tx, { tenantId, scope, actorId: null }, command, now));
const play = (viewer: string | null, playlist?: string, instant = now) =>
	system((tx) =>
		authorizeMediaPlayback(tx, { scope, tenantId, viewerId: viewer, versionId, playlistVersionId: playlist }, instant),
	);
beforeAll(async () => {
	api = await startApi();
	tenantId = (await api.administrator('media-grant@example.test', 'Pilot')).tenantId;
	otherTenant = (await api.administrator('media-other-grant@example.test', 'Pilot')).tenantId;
	const library = await api.owner
		.selectFrom('mediaLibraries')
		.select('id')
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.executeTakeFirstOrThrow();
	const source = uuid();
	await api.owner.insertInto('mediaAssets').values({ tenantId, scope, id: assetId, libraryId: library.id }).execute();
	await api.owner
		.insertInto('mediaVersions')
		.values(
			[source, versionId].map((id) => ({
				id,
				tenantId,
				scope,
				assetId,
				durationSeconds: 20,
				title: 'Übung',
				language: 'de',
			})),
		)
		.execute();
	await sql`INSERT INTO media_library_settings (id,tenant_id,scope,display_name,internal_library,public_catalog,personal_assignments,sales,min_days,default_days,max_days)
 VALUES (${library.id},${tenantId},${scope},'Pilot',true,true,true,true,1,28,365)`.execute(api.owner);
	await sql`INSERT INTO auth.media_viewers(id,tenant_id,scope,email,verified_at) VALUES(${viewerId},${tenantId},${scope},'viewer@example.test',now())`.execute(
		api.owner,
	);
	await sql`INSERT INTO media_version_publications(id,asset_id,source_version_id,tenant_id,scope,details,public_listing,free_playback,personal_eligible,package_eligible)
 VALUES(${versionId},${assetId},${source},${tenantId},${scope},'{}',false,false,true,true)`.execute(api.owner);
	await sql`INSERT INTO media_editorial_assets(id,tenant_id,scope,draft) VALUES(${assetId},${tenantId},${scope},'{}')`.execute(
		api.owner,
	);
	await system((tx) =>
		sql`UPDATE media_editorial_assets SET current_version_id=${versionId} WHERE id=${assetId}`.execute(tx),
	);
	await sql`INSERT INTO media_playlists(id,tenant_id,scope,draft) VALUES(${playlistId},${tenantId},${scope},'{}')`.execute(
		api.owner,
	);
	await sql`INSERT INTO media_playlist_versions(id,playlist_id,tenant_id,scope,details,public_listing,free_playback,personal_eligible,package_eligible)
 VALUES(${playlistVersionId},${playlistId},${tenantId},${scope},'{}',true,false,true,true)`.execute(api.owner);
	await sql`INSERT INTO media_playlist_entries(tenant_id,scope,playlist_version_id,media_version_id,position,pause_seconds,repetitions)
 VALUES(${tenantId},${scope},${playlistVersionId},${versionId},0,5,1)`.execute(api.owner);
	await system((tx) =>
		sql`UPDATE media_playlists SET current_version_id=${playlistVersionId} WHERE id=${playlistId}`.execute(tx),
	);
});
afterAll(async () => {
	await api?.stop();
});
it('uses an exclusive local end through both Swiss daylight saving changes', async () => {
	const end = (date: string) => system((tx) => mediaGrantEndForDate(tx, tenantId, date));
	for (const [day, utc] of [
		['2030-03-30', '2030-03-30T23:00:00.000Z'],
		['2030-03-31', '2030-03-31T22:00:00.000Z'],
		['2030-10-26', '2030-10-26T22:00:00.000Z'],
		['2030-10-27', '2030-10-27T23:00:00.000Z'],
	])
		expect((await end(day!)).toISOString()).toBe(utc);
});
it('separates independent grants, honors exact playlist membership and prevents lost updates on replay', async () => {
	const endsAt = '2030-04-01T22:00:00.000Z',
		base = { viewerId, startsAt: now.toISOString(), endsAt, sourceId: origin };
	const personal = {
		...base,
		action: 'issue',
		grantId: uuid(),
		operationId: uuid(),
		source: 'personal',
		target: { kind: 'video', id: versionId },
	} as const;
	const playlistGrant = {
		...base,
		action: 'issue',
		grantId: uuid(),
		operationId: uuid(),
		source: 'personal',
		target: { kind: 'playlist', id: playlistVersionId },
	} as const;
	expect((await play(null)).allowed).toBe(false);
	await expect(change({ ...playlistGrant, source: 'paid' })).rejects.toMatchObject({ status: 409 });
	await Promise.all([change(personal), change(personal), change(playlistGrant)]);
	await api.owner
		.updateTable('mediaLibrarySettings')
		.set({ personalAssignments: false })
		.where('tenantId', '=', tenantId)
		.execute();
	expect((await play(viewerId, playlistVersionId)).allowed).toBe(false);
	await api.owner
		.updateTable('mediaLibrarySettings')
		.set({ personalAssignments: true })
		.where('tenantId', '=', tenantId)
		.execute();
	expect(await play(viewerId, playlistVersionId)).toEqual({ allowed: true, validUntil: new Date(endsAt) });
	expect((await play(viewerId, uuid())).allowed).toBe(false);
	expect((await play(uuid())).allowed).toBe(false);
	expect((await play(viewerId, undefined, new Date(endsAt))).allowed).toBe(false);
	const cross = (tenant: string, area: 'physio' | 'spitex') =>
		system((tx) => authorizeMediaPlayback(tx, { tenantId: tenant, scope: area, viewerId, versionId }, now), tenant);
	expect((await cross(otherTenant, 'physio')).allowed).toBe(false);
	expect((await cross(tenantId, 'spitex')).allowed).toBe(false);
	await system((tx) => sql`UPDATE media_playlists SET blocked=true WHERE id=${playlistId}`.execute(tx));
	expect((await play(viewerId, playlistVersionId)).allowed).toBe(false);
	expect((await play(viewerId)).allowed).toBe(true);
	await system((tx) => sql`UPDATE media_editorial_assets SET blocked=true WHERE id=${assetId}`.execute(tx));
	expect((await play(viewerId)).allowed).toBe(false);
	await system((tx) => sql`UPDATE media_editorial_assets SET blocked=false WHERE id=${assetId}`.execute(tx));
	await change({ action: 'revoke', revision: 1, grantId: playlistGrant.grantId, operationId: uuid() });
	expect((await play(viewerId)).allowed).toBe(true);
	const extension = {
		action: 'extend',
		revision: 1,
		grantId: personal.grantId,
		endsAt: '2030-04-28T22:00:00.000Z',
		operationId: uuid(),
	} as const;
	await Promise.all([change(extension), change(extension)]);
	await expect(change({ ...extension, endsAt: '2030-05-01T10:00:00.000Z' })).rejects.toMatchObject({ status: 409 });
	const updated = await Promise.allSettled([
		change({ ...extension, operationId: uuid(), revision: 2, endsAt: '2030-05-05T10:00:00.000Z' }),
		change({ ...extension, operationId: uuid(), revision: 2, endsAt: '2030-06-05T10:00:00.000Z' }),
	]);
	expect(updated.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
	expect((await change(personal)).revision).toBe(3);
	expect(await system((tx) => tx.selectFrom('auth.mediaGrantOperations').select('id').execute())).toHaveLength(5);
});
