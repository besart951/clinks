import { type EditorialKind } from '@clinks/contracts/media-editorial';
import { asTenantSystem, type Tx } from '@clinks/db/scope';
import type { MediaScope } from '@clinks/domain/media';
import { mediaPermission } from '@clinks/domain/media';
import { roleGrants } from '@clinks/domain/permissions';
import { sql } from 'kysely';
import type { MemberScope } from '../permissions.ts';
import { activeRole } from '../permissions.ts';

export async function withdrawalImpact(tx: Tx, actor: MemberScope, scope: MediaScope, kind: EditorialKind, id: string) {
	const role = await activeRole(tx, actor.tenantId, actor.userId);
	const mayOpen =
		roleGrants(role, mediaPermission(scope, 'assign')) &&
		roleGrants(role, scope === 'physio' ? 'physio.read' : 'spitex.read');
	return asTenantSystem(tx, actor, async (system) => {
		const target =
			kind === 'playlist'
				? sql`EXISTS (SELECT FROM media_playlist_versions v WHERE v.id=t.playlist_version_id AND v.playlist_id=${id})`
				: sql`EXISTS (
 SELECT FROM media_version_publications v WHERE v.asset_id=${id} AND (v.id=t.media_version_id OR EXISTS (SELECT FROM media_playlist_entries e WHERE e.playlist_version_id=t.playlist_version_id AND e.media_version_id=v.id)))`;
		const result = await sql<{ count: number; offers: number; paid: number }>`WITH targets AS (
 SELECT 'plan' AS source,plan_id AS id,tenant_id,scope,media_version_id,playlist_version_id FROM media_current_plan_targets
 UNION ALL SELECT 'offer',offer_id,tenant_id,scope,media_version_id,playlist_version_id FROM media_current_offer_targets
 UNION ALL SELECT 'paid',id,tenant_id,scope,media_version_id,playlist_version_id FROM auth.media_grants WHERE source='paid' AND ends_at>now() AND revoked_at IS NULL)
 SELECT (count(DISTINCT t.id) FILTER (WHERE t.source='plan'))::int AS count,
 (count(DISTINCT t.id) FILTER (WHERE t.source='offer'))::int AS offers,
 (count(DISTINCT t.id) FILTER (WHERE t.source='paid'))::int AS paid FROM targets t
 WHERE t.tenant_id=${actor.tenantId} AND t.scope=${scope} AND ${target}`.execute(system);
		const links = mayOpen
			? (
					await sql<{
						planId: string;
						recipientId: string;
						through: string;
					}>`SELECT DISTINCT t.plan_id,coalesce(v.party_id,v.user_id) AS recipient_id,p.through FROM media_current_plan_targets t
 JOIN auth.media_plans p ON p.id=t.plan_id JOIN auth.media_viewers v ON v.id=p.viewer_id
 WHERE t.tenant_id=${actor.tenantId} AND t.scope=${scope} AND ${target}
 AND ((v.scope='physio' AND EXISTS(SELECT FROM parties x JOIN party_roles r ON r.party_id=x.id WHERE x.id=v.party_id AND NOT x.archived AND r.role='patient'))
 OR (v.scope='spitex' AND EXISTS(SELECT FROM memberships m JOIN roles r ON r.id=m.role_id WHERE m.tenant_id=t.tenant_id AND m.user_id=v.user_id AND m.status='active' AND NOT m.platform_access AND (r.kind='administrator' OR r.permissions && ARRAY['spitex.read','spitex.own.read']::text[]))))
 ORDER BY p.through,t.plan_id LIMIT 100`.execute(system)
				).rows
			: [];
		return { ...result.rows[0]!, links };
	});
}
