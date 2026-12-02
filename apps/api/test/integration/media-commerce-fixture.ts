import { inScope } from '@clinks/db/scope';
import { sql } from 'kysely';
import { uuid } from '../../src/crypto.ts';
import type { Api } from './harness.ts';
export async function seedMediaSelling(
	api: Api,
	tenantId: string,
	merchant: string,
	video: string,
	programs: string[],
) {
	const scope = 'physio' as const;
	const library = await api.owner
		.selectFrom('mediaLibraries')
		.select('id')
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.executeTakeFirstOrThrow();
	await api.owner
		.insertInto('auth.mediaMerchants')
		.values({ id: merchant, tenantId, scope, seller: 'Practice CH', approved: true })
		.execute();
	await sql`INSERT INTO media_library_settings (id,tenant_id,scope,display_name,internal_library,public_catalog,personal_assignments,sales,min_days,default_days,max_days)
 VALUES (${library.id},${tenantId},${scope},'Practice',true,true,true,true,1,28,365)`.execute(api.owner);
	const asset = uuid(),
		source = uuid();
	await api.owner.insertInto('mediaAssets').values({ id: asset, tenantId, scope, libraryId: library.id }).execute();
	await api.owner
		.insertInto('mediaVersions')
		.values(
			[source, video].map((id) => ({
				id,
				assetId: asset,
				tenantId,
				scope,
				title: 'Übung',
				language: 'de',
				durationSeconds: 20,
			})),
		)
		.execute();
	await sql`INSERT INTO media_version_publications(id,asset_id,source_version_id,tenant_id,scope,details,public_listing,free_playback,personal_eligible,package_eligible)
 VALUES(${video},${asset},${source},${tenantId},${scope},'{"title":"Übung"}',false,false,true,true)`.execute(api.owner);
	await sql`INSERT INTO media_editorial_assets(id,tenant_id,scope,draft) VALUES(${asset},${tenantId},${scope},'{}')`.execute(
		api.owner,
	);
	await inScope(api.db, { tenantId, userId: null }, (tx) =>
		sql`UPDATE media_editorial_assets SET current_version_id=${video} WHERE id=${asset}`.execute(tx),
	);
	for (const id of programs) {
		const playlist = uuid();
		await sql`INSERT INTO media_playlists(id,tenant_id,scope,draft) VALUES(${playlist},${tenantId},${scope},'{}')`.execute(
			api.owner,
		);
		await sql`INSERT INTO media_playlist_versions(id,playlist_id,tenant_id,scope,details,public_listing,free_playback,personal_eligible,package_eligible)
 VALUES(${id},${playlist},${tenantId},${scope},'{"title":"Programm"}',true,false,true,true)`.execute(api.owner);
		await sql`INSERT INTO media_playlist_entries(tenant_id,scope,playlist_version_id,media_version_id,position,pause_seconds,repetitions) VALUES(${tenantId},${scope},${id},${video},0,2,1)`.execute(
			api.owner,
		);
		await inScope(api.db, { tenantId, userId: null }, (tx) =>
			sql`UPDATE media_playlists SET current_version_id=${id} WHERE id=${playlist}`.execute(tx),
		);
	}
}
