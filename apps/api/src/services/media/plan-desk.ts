import { sql } from 'kysely';
import { type Tx } from '@clinks/db/scope';
import { readLibrarySettings } from './settings.ts';
import { type GrantActor } from './grants.ts';
import { planOptions, type PlanRecipient, readPlans } from './plan-reads.ts';

export async function planDesk(tx: Tx, a: GrantActor, r: PlanRecipient, now: Date) {
	const { scope } = a;
	const {
		personalAssignments: enabled,
		minDays,
		maxDays,
		defaultDays,
	} = await readLibrarySettings(tx, a.tenantId, scope);
	const {
		rows: [{ today }],
	} = await sql<{
		today: string;
	}>`SELECT (${now}::timestamptz AT TIME ZONE time_zone)::date AS today FROM tenants WHERE id=${a.tenantId}`.execute(
		tx,
	);
	return {
		enabled,
		minDays,
		maxDays,
		defaultDays,
		today,
		verified: (!!r.viewerId && r.current) || scope === 'spitex',
		addresses: r.addresses,
		options: enabled ? await planOptions(tx, a) : [],
		plans: r.viewerId ? await readPlans(tx, a, r.viewerId, false, now) : [],
	};
}
export async function playlistUpdates(db: Tx, tenantId: string, playlistId: string, now: Date, cursor?: string) {
	const { rows } = await sql<{
		planId: string;
		recipientId: string;
		revision: number;
		title: string;
		through: string;
		previous: string;
		itemId: string;
	}>`SELECT i.id item_id,p.id plan_id,v.party_id recipient_id,p.revision,p.through,old.id previous,old.details->>'title' title
 FROM auth.media_plan_items i JOIN auth.media_plans p ON p.id=i.plan_id JOIN auth.media_viewers v ON v.id=p.viewer_id
 JOIN auth.media_grants g ON g.id=i.grant_id JOIN media_playlist_versions old ON old.id=g.playlist_version_id
 JOIN media_playlists l ON l.id=old.playlist_id JOIN parties party ON party.id=v.party_id
 WHERE p.tenant_id=${tenantId} AND p.scope='physio' AND NOT p.revoked AND NOT l.blocked AND NOT party.archived AND g.revoked_at IS NULL
 AND EXISTS(SELECT FROM party_roles r WHERE r.party_id=party.id AND r.role='patient')
 AND l.id=${playlistId} AND old.id<>l.current_version_id AND g.ends_at>${now}
 AND (${cursor ?? null}::uuid IS NULL OR i.id>${cursor ?? null}::uuid) ORDER BY i.id LIMIT 51`.execute(db);
	return {
		items: rows.slice(0, 50).map(({ itemId: _, ...row }) => row),
		cursor: rows.length > 50 ? rows[49]?.itemId : undefined,
	};
}
