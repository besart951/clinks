import type { Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import type { MediaContext } from './access.ts';
import type { CatalogDetail } from '@clinks/contracts/media-catalog';
import {
	catalogProjection,
	type ListedItem,
	type ListedEntry,
	type ListedVideo,
} from '@clinks/contracts/media-catalog-projection';
import type { EditorialKind } from '@clinks/contracts/media-editorial';
import { listed, projection } from './catalog-listing.ts';
import { catalogNotFound } from './catalog-access.ts';

/** Leave a placeholder for each hidden exercise without loading its text into the public projection. */
async function playlistExercises(tx: Tx, ctx: MediaContext, id: string) {
	const { rows } = await sql<ListedEntry | { id: null }>`${listed(ctx)}
 SELECT pv.details->'entries'->e.position as entry,v.language,v.id,v.details->'translations' as translations,v.title,
 v.details->>'cover' as cover,v.details->>'instructions' as instructions,e.pause_seconds,e.repetitions,v.free
 FROM media_playlist_entries e JOIN media_playlist_versions pv ON pv.id=e.playlist_version_id
 LEFT JOIN listed v ON v.id=e.media_version_id AND v.kind='video' AND v.free
 WHERE e.tenant_id=${ctx.tenantId} AND e.scope=${ctx.scope} AND e.playlist_version_id=${id} ORDER BY e.position`.execute(
		tx,
	);
	return rows.map((row) => (row.id === null ? null : row));
}

async function preview(tx: Tx, ctx: MediaContext, id: string) {
	const { rows } =
		await sql<ListedVideo>`${listed(ctx)} SELECT id,language,free,details->'translations' as translations,title,details->>'instructions' as instructions FROM listed WHERE id=${id} AND kind='video' AND free`.execute(
			tx,
		);
	return rows[0] ?? null;
}

export async function publicCatalogDetail(
	tx: Tx,
	ctx: MediaContext,
	kind: EditorialKind,
	id: string,
): Promise<CatalogDetail> {
	const cte = listed(ctx);
	const { rows } = await sql<
		ListedItem & { instructions: string; trailerId: string | null }
	>`${cte} SELECT ${projection},CASE WHEN free THEN details->>'instructions' ELSE '' END AS instructions,details->>'trailerVersionId' AS trailer_id FROM listed WHERE id=${id} AND kind=${kind}`.execute(
		tx,
	);
	const row = rows[0];
	if (!row) throw catalogNotFound();
	const entries = row.free && row.kind === 'playlist' ? await playlistExercises(tx, ctx, id) : [];
	const trailer = row.trailerId ? await preview(tx, ctx, row.trailerId) : null;
	return catalogProjection(row, entries, trailer);
}
