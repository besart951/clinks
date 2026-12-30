import { offerView, publicOffer, type OfferManagement, type OfferView } from '@clinks/contracts/media-offers';
import type { Tx } from '@clinks/db/scope';
import { asTenantSystem } from '@clinks/db/scope';
import type { MediaScope } from '@clinks/domain/media';
import { sql } from 'kysely';
import type { MemberScope } from '../permissions.ts';
import type { MediaContext } from './access.ts';
/** Includes room for the independent checkout gateway to veto a merchant using its configured mode. */
async function readOffers(
	tx: Tx,
	ctx: MediaContext,
	now: Date,
	publicOnly: boolean,
	gatewayReady = false,
	versionId?: string,
) {
	const { tenantId, scope } = ctx;
	const published = publicOnly
		? sql`AND NOT o.paused AND m.approved AND coalesce(settings.public_catalog,false) AND coalesce(settings.sales,false)
 AND (v.starts_at IS NULL OR v.starts_at<=${now}) AND (v.ends_at IS NULL OR v.ends_at>${now}) AND content.eligible`
		: sql``;
	const result = await sql<Omit<OfferView, 'startsAt' | 'endsAt'> & { startsAt: Date | null; endsAt: Date | null }>`
 SELECT o.id,o.revision,o.paused,o.practice_subscription,v.id AS version_id,v.merchant_id,v.title,v.terms,v.amount_rappen,v.unit,v.units,v.starts_at,v.ends_at,
 m.seller, content.items,(m.checkout_approved AND ${gatewayReady}::boolean AND content.eligible) AS checkout_ready
 FROM media_offers o JOIN media_offer_versions v ON v.id=o.current_version_id JOIN auth.media_merchants m ON m.id=v.merchant_id
 LEFT JOIN media_library_settings settings ON (settings.tenant_id,settings.scope)=(o.tenant_id,o.scope)
 CROSS JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('id',coalesce(i.media_version_id,i.playlist_version_id),
 'kind',CASE WHEN i.media_version_id IS NULL THEN 'playlist' ELSE 'video' END,'title',i.title) ORDER BY i.title,i.id) AS items,
 bool_and(t.id IS NOT NULL) AS eligible FROM media_offer_items i
 LEFT JOIN media_sale_targets t ON (t.tenant_id,t.scope,t.id,t.kind)=(i.tenant_id,i.scope,coalesce(i.media_version_id,i.playlist_version_id),CASE WHEN i.media_version_id IS NULL THEN 'playlist' ELSE 'video' END)
 WHERE i.offer_version_id=v.id) content
 WHERE o.tenant_id=${tenantId} AND o.scope=${scope} ${versionId ? sql`AND v.id=${versionId}` : sql``} ${published} ORDER BY v.title,o.id`.execute(
		tx,
	);
	return result.rows.map((row) =>
		offerView.parse({
			...row,
			startsAt: row.startsAt?.toISOString() ?? null,
			endsAt: row.endsAt?.toISOString() ?? null,
		}),
	);
}

export async function catalogOffers(tx: Tx, ctx: MediaContext, now: Date, gatewayReady = false, versionId?: string) {
	return (await readOffers(tx, ctx, now, true, gatewayReady, versionId)).map((offer) => publicOffer.parse(offer));
}

export async function currentOffer(tx: Tx, ctx: MediaContext, versionId: string, now: Date) {
	return (await readOffers(tx, ctx, now, false, false, versionId))[0];
}

export async function manageOffers(tx: Tx, actor: MemberScope, scope: MediaScope, now: Date): Promise<OfferManagement> {
	const { tenantId } = actor;
	const merchants = await tx
		.selectFrom('auth.mediaMerchants')
		.select(['id', 'seller'])
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.where('approved', '=', true)
		.orderBy('seller')
		.execute();
	const { rows: choices } = await sql<
		OfferManagement['choices'][number]
	>`SELECT id,kind,title FROM media_sale_targets WHERE tenant_id=${tenantId} AND scope=${scope} AND current ORDER BY title,id`.execute(
		tx,
	);
	const result = { offers: await readOffers(tx, { tenantId, scope }, now, false), merchants, choices };
	if (scope !== 'physio') return result;
	return { ...result, ...(await subscriptionOverview(tx, actor, now)) };
}

/** Count active viewers only. The seller never needs their identities. */
function subscriptionOverview(tx: Tx, actor: MemberScope, now: Date) {
	const { tenantId } = actor;
	return asTenantSystem(tx, actor, async (db) => {
		const subscriptions = await sql<{ id: string; count: number }>`
   SELECT v.offer_id AS id, count(DISTINCT o.viewer_id)::int AS count
     FROM auth.media_orders o
     JOIN auth.media_settlements s ON s.order_id=o.id
     JOIN media_offer_versions v ON v.id=o.offer_version_id
    WHERE o.tenant_id=${tenantId} AND o.scope='physio' AND NOT s.refunded
      AND s.starts_at<=${now} AND s.ends_at>${now} AND v.unit IN ('month','year')
    GROUP BY v.offer_id`.execute(db);
		const playlists = await sql<{ title: string }>`
    SELECT p.details->>'title' AS title FROM media_playlist_versions p
    JOIN media_playlists l ON l.current_version_id=p.id
    JOIN media_sale_targets st ON st.id=p.id AND st.kind='playlist'
    WHERE p.tenant_id=${tenantId} AND p.scope='physio' AND p.details->>'inSubscription'='true'
    ORDER BY title,p.id`.execute(db);
		return { subscriptions: subscriptions.rows, playlists: playlists.rows.map((p) => p.title) };
	});
}
