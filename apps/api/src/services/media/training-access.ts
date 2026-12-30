import { subscriptionAccess } from './subscriptions.ts';
import { sql } from 'kysely';
import type { Tx } from '@clinks/db/scope';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { forbidden } from '../../errors.ts';

export type TrainingViewer = ViewerContext & { viewerId: string };
export type TrainingRef = { programId: string; kind: 'personal' | 'subscription' };
type Target = { versionId: string; playlistVersionId?: string | null };

// A suspension applies to all versions, even to a different exercise later in a saved workout.
// Do not compare against current_version_id. A new publication does not rewrite a running workout.
export const availableSnapshot = sql`NOT EXISTS(
 SELECT FROM jsonb_array_elements(t.snapshot->'clips') AS clip
 LEFT JOIN media_version_publications v ON v.id=(clip->>'versionId')::uuid AND v.tenant_id=t.tenant_id AND v.scope=t.scope
 LEFT JOIN media_editorial_assets a ON a.id=v.asset_id
 LEFT JOIN media_playlist_versions pv ON pv.id=(clip->>'playlistVersionId')::uuid AND pv.tenant_id=t.tenant_id AND pv.scope=t.scope
 LEFT JOIN media_playlists l ON l.id=pv.playlist_id
 WHERE a.blocked IS NOT FALSE OR (clip->>'playlistVersionId' IS NOT NULL AND l.blocked IS NOT FALSE)
)`;

// Bind the request to the selected programme. Another free or paid grant must
// never override a revoked programme, a disabled library or a suspended video.
export async function trainingAccess(tx: Tx, ctx: TrainingViewer, id: string, clip: Target, now: Date) {
	const target = { versionId: clip.versionId, playlistVersionId: clip.playlistVersionId ?? null };
	const { rows } = await sql<TrainingRef>`SELECT kind,program_id FROM auth.media_trainings
 WHERE id=${id} AND tenant_id=${ctx.tenantId} AND scope=${ctx.scope} AND viewer_id=${ctx.viewerId}
 AND snapshot->'clips' @> ${JSON.stringify([target])}::jsonb`.execute(tx);
	const row = rows[0];
	if (!row) throw forbidden();
	return authorizeSavedClip(tx, ctx, row, clip, now);
}

/** Call only with a clip selected from the viewer's stored training. */
export async function authorizeSavedClip(tx: Tx, ctx: TrainingViewer, row: TrainingRef, clip: Target, now: Date) {
	const playlist = clip.playlistVersionId ?? null;
	if (row.kind === 'subscription') return subscriptionAccess(tx, ctx, clip.versionId, playlist, now);
	const { rows } = await sql<{ endsAt: Date }>`SELECT g.ends_at
 FROM auth.media_plans p JOIN auth.media_plan_items i ON i.plan_id=p.id
 JOIN auth.media_grants g ON g.id=i.grant_id
 JOIN media_library_settings s ON s.tenant_id=p.tenant_id AND s.scope=p.scope
 JOIN media_version_publications v ON v.id=${clip.versionId} AND v.tenant_id=p.tenant_id AND v.scope=p.scope
 JOIN media_editorial_assets a ON a.id=v.asset_id
 LEFT JOIN media_playlist_versions original ON original.id=${playlist}::uuid
 LEFT JOIN media_playlists l ON l.id=original.playlist_id
 LEFT JOIN media_playlist_versions assigned ON assigned.id=g.playlist_version_id
 WHERE p.tenant_id=${ctx.tenantId} AND p.scope=${ctx.scope} AND p.viewer_id=${ctx.viewerId} AND p.id=${row.programId}
 AND NOT p.revoked AND s.personal_assignments AND NOT a.blocked AND v.personal_eligible
 AND g.viewer_id=p.viewer_id AND g.source='personal' AND g.revoked_at IS NULL AND g.starts_at<=${now} AND g.ends_at>${now}
 AND ((${playlist}::uuid IS NULL AND g.media_version_id=v.id) OR
 (original.personal_eligible AND NOT l.blocked AND assigned.playlist_id=original.playlist_id AND assigned.personal_eligible AND EXISTS(SELECT FROM media_playlist_entries e WHERE e.playlist_version_id=original.id AND e.media_version_id=v.id)))`.execute(
		tx,
	);
	if (!rows[0]) throw forbidden();
	return { allowed: true as const, validUntil: rows[0].endsAt };
}
