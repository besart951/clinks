import { sql } from 'kysely';
import type { Tx } from '@clinks/db/scope';
import type { PlanView } from '@clinks/contracts/media-assignments';
import { entryText, viewerText, type EditorialDetails } from '@clinks/contracts/media-editorial';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { forbidden } from '../../errors.ts';
type Subscriber = ViewerContext & { viewerId: string };

async function coverage(tx: Tx, ctx: Subscriber, now: Date) {
	if (ctx.scope !== 'physio') return;
	const { rows } = await sql<{ startsAt: Date; endsAt: Date }>`
 SELECT s.starts_at,s.ends_at FROM auth.media_settlements s JOIN auth.media_orders o ON o.id=s.order_id
 JOIN media_offer_versions v ON v.id=o.offer_version_id JOIN media_offers a ON a.id=v.offer_id
 WHERE o.viewer_id=${ctx.viewerId} AND o.scope=${ctx.scope} AND o.tenant_id=${ctx.tenantId}
 AND NOT s.refunded AND s.starts_at<=${now} AND s.ends_at>${now}
 AND v.unit IN ('month','year') AND a.practice_subscription
 AND EXISTS(SELECT FROM auth.media_grants g WHERE g.source='paid' AND g.source_id=s.id AND g.revoked_at IS NULL AND g.viewer_id=o.viewer_id AND g.starts_at<=${now} AND g.ends_at>${now})
 ORDER BY s.ends_at DESC LIMIT 1`.execute(tx);
	return rows[0];
}

export async function subscriptionAccess(tx: Tx, ctx: Subscriber, version: string, playlist: string | null, now: Date) {
	const period = await coverage(tx, ctx, now);
	if (!period || !playlist) throw forbidden();
	const { rows } = await sql`SELECT FROM media_playlist_versions p
 JOIN media_playlists l ON l.id=p.playlist_id
 JOIN media_playlist_entries e ON e.playlist_version_id=p.id
 JOIN media_version_publications v ON v.id=e.media_version_id
 JOIN media_editorial_assets a ON a.id=v.asset_id
 WHERE p.tenant_id=${ctx.tenantId} AND p.scope=${ctx.scope}
 AND p.id=${playlist} AND v.id=${version} AND NOT l.blocked AND NOT a.blocked
 AND p.package_eligible AND v.package_eligible AND p.details->>'inSubscription'='true'`.execute(tx);
	if (!rows.length) throw forbidden();
	return { allowed: true as const, validUntil: period.endsAt };
}

export async function subscriptionPrograms(tx: Tx, ctx: Subscriber, now: Date): Promise<PlanView[]> {
	const period = await coverage(tx, ctx, now);
	if (!period) return [];
	const { rows } = await sql<{
		id: string;
		version: string;
		resumeOnly: boolean;
		details: EditorialDetails;
		videos: EditorialDetails[];
	}>`
 SELECT l.id,p.id AS version,p.id<>l.current_version_id AS resume_only,p.details,jsonb_agg(v.details ORDER BY e.position) videos
 FROM media_playlists l JOIN media_playlist_versions live ON live.id=l.current_version_id
 LEFT JOIN auth.media_trainings t ON t.program_id=l.id AND t.kind='subscription' AND t.viewer_id=${ctx.viewerId} AND t.tenant_id=l.tenant_id AND t.scope=l.scope
 JOIN media_playlist_versions p ON p.playlist_id=l.id AND p.id=CASE
 WHEN live.details->>'inSubscription'='true' THEN live.id
 ELSE (t.snapshot->'clips'->0->>'playlistVersionId')::uuid END
 JOIN media_playlist_entries e ON e.playlist_version_id=p.id
 JOIN media_version_publications v ON v.id=e.media_version_id JOIN media_editorial_assets a ON a.id=v.asset_id
 WHERE l.tenant_id=${ctx.tenantId} AND l.scope=${ctx.scope} AND NOT l.blocked AND p.package_eligible AND p.details->>'inSubscription'='true'
 GROUP BY l.id,p.id HAVING bool_and(v.package_eligible AND NOT a.blocked) ORDER BY p.details->>'title'`.execute(tx);
	return rows.map(({ id, version, resumeOnly, details, videos }) => ({
		id,
		access: 'subscription',
		...(resumeOnly ? { resumeOnly } : {}),
		revision: 1,
		revoked: false,
		startsOn: period.startsAt.toISOString().slice(0, 10),
		through: new Date(period.endsAt.getTime() - 1).toISOString().slice(0, 10),
		instruction: details.instructions,
		position: null,
		targets: [
			{
				kind: 'playlist',
				id: version,
				title: details.title,
				cover: details.cover,
				translations: viewerText(details.translations, true),
			},
		],
		clips: details.entries.map((entry, i) => ({
			...entryText(
				{
					...videos[i]!,
					language: videos[i]?.language ?? details.language,
					instructions: videos[i]?.instructions ?? '',
				},
				entry,
			),
			versionId: entry.mediaVersionId,
			playlistVersionId: version,
			cover: videos[i]!.cover,
			repetitions: entry.repetitions,
			pauseSeconds: entry.pauseSeconds,
		})),
	}));
}
