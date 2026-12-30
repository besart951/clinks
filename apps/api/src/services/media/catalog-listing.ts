import { sql } from 'kysely';
import type { MediaContext } from './access.ts';
// Only the current, explicitly listed publication is addressable. A block hides all of its versions.
export function listed(ctx: MediaContext) {
	return sql`WITH listed AS (
 SELECT p.id,'video'::text AS kind,v.title,v.language,v.duration_seconds,p.free_playback AS free,true AS poster,p.details
 FROM media_editorial_assets a JOIN media_version_publications p ON p.id=a.current_version_id JOIN media_versions v ON v.id=p.id
 WHERE a.tenant_id=${ctx.tenantId} AND a.scope=${ctx.scope} AND NOT a.blocked AND p.public_listing
 UNION ALL
 SELECT pv.id,'playlist',pv.details->>'title',pv.details->>'language',coalesce((
 SELECT sum((v.duration_seconds::bigint*e.repetitions)+e.pause_seconds) FROM media_playlist_entries e JOIN media_versions v ON v.id=e.media_version_id WHERE e.playlist_version_id=pv.id
 ),0)::bigint,pv.free_playback,false,pv.details FROM media_playlists l JOIN media_playlist_versions pv ON pv.id=l.current_version_id
 WHERE l.tenant_id=${ctx.tenantId} AND l.scope=${ctx.scope} AND NOT l.blocked AND pv.public_listing
 )`;
}
export const projection = sql`details->'translations' as translations,id,kind,title,language,duration_seconds::float8 AS duration_seconds,free,poster,details->>'cover' as cover`;
