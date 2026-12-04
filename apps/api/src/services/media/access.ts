import { sql } from 'kysely';
import type { Tx } from '@clinks/db/scope';
import type { MediaScope } from '@clinks/domain/media';
import {
	decideMediaAccess,
	type GrantSource,
	type MediaGrantWindow,
	type PublishedMedia,
} from '@clinks/domain/media-access';

export interface MediaContext {
	tenantId: string;
	scope: MediaScope;
}
export type PlaybackRequest = MediaContext & {
	viewerId: string | null;
	versionId: string;
	playlistVersionId?: string | null;
};

type PlaybackRow = PublishedMedia & {
	catalog: boolean;
	source: GrantSource | null;
	startsAt: Date | null;
	endsAt: Date | null;
};

/** Internal API. The portal session supplies viewerId; RLS binds the transaction to the verified tenant.
 * Read publication, suspensions, exact playlist membership and grants from one database snapshot.
 */
export async function authorizeMediaPlayback(tx: Tx, request: PlaybackRequest, now: Date) {
	const { tenantId, scope, versionId, viewerId, playlistVersionId = null } = request;
	const { rows } = await sql<PlaybackRow>`
 WITH lists AS (
   SELECT DISTINCT pv.id, p.blocked, pv.personal_eligible, pv.package_eligible,
     (p.current_version_id=pv.id AND pv.public_listing AND pv.free_playback) AS free
   FROM media_playlist_entries e
   JOIN media_playlist_versions pv ON (pv.tenant_id,pv.scope,pv.id)=(e.tenant_id,e.scope,e.playlist_version_id)
   JOIN media_playlists p ON (p.tenant_id,p.scope,p.id)=(pv.tenant_id,pv.scope,pv.playlist_id)
   WHERE (e.tenant_id,e.scope,e.media_version_id)=(${tenantId}::uuid,${scope},${versionId}::uuid)
 ), windows AS (
   SELECT g.source,g.starts_at,g.ends_at FROM auth.media_grants g
   LEFT JOIN lists l ON l.id=g.playlist_version_id
   WHERE g.tenant_id=${tenantId} AND g.scope=${scope} AND g.viewer_id=${viewerId}
     AND g.revoked_at IS NULL AND g.starts_at<=${now} AND g.ends_at>${now}
     AND ((g.media_version_id=${versionId} AND ${playlistVersionId}::uuid IS NULL)
       OR (NOT l.blocked AND (l.id=${playlistVersionId} OR ${playlistVersionId}::uuid IS NULL)
         AND CASE g.source WHEN 'personal' THEN l.personal_eligible ELSE l.package_eligible END))
 )
 SELECT a.blocked OR coalesce(requested.blocked,false) AS blocked,
   (a.current_version_id=p.id AND p.public_listing AND p.free_playback AND (${playlistVersionId}::uuid IS NULL OR requested.free)) AS free,
   (p.personal_eligible AND coalesce(s.personal_assignments,false)) AS personal,p.package_eligible AS paid,coalesce(s.public_catalog,false) AS catalog,
   w.source,w.starts_at,w.ends_at
 FROM media_version_publications p
 JOIN media_editorial_assets a ON (a.tenant_id,a.scope,a.id)=(p.tenant_id,p.scope,p.asset_id)
 LEFT JOIN media_library_settings s ON (s.tenant_id,s.scope)=(p.tenant_id,p.scope)
 LEFT JOIN lists requested ON requested.id=${playlistVersionId}
 LEFT JOIN windows w ON true
 WHERE (p.tenant_id,p.scope,p.id)=(${tenantId}::uuid,${scope},${versionId}::uuid) AND media_can(p.scope,'assign')
   AND (${playlistVersionId}::uuid IS NULL OR requested.id IS NOT NULL)`.execute(tx);
	const media = rows[0];
	if (!media) return { allowed: false } as const;
	const grants: MediaGrantWindow[] = [];
	for (const row of rows) {
		if (row.source && row.startsAt && row.endsAt)
			grants.push({ source: row.source, startsAt: row.startsAt, endsAt: row.endsAt, revokedAt: null });
	}
	return decideMediaAccess(media, media.catalog, grants, now);
}
