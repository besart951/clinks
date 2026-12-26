import { sql } from 'kysely';
import type { Tx } from '@clinks/db/scope';
import {
	offerView,
	sameOfferTerms,
	publicOffer,
	type OfferManagement,
	type OfferWrite,
	type OfferPause,
	type OfferView,
} from '@clinks/contracts/media-offers';
import { ApiError } from '../../errors.ts';
import { uuid } from '../../crypto.ts';
import type { MediaContext } from './access.ts';

const conflict = () => new ApiError(409, 'error.conflict');
const invalid = () => new ApiError(400, 'error.validation');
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

export async function manageOffers(tx: Tx, ctx: MediaContext, now: Date): Promise<OfferManagement> {
	const { tenantId, scope } = ctx;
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
	return { offers: await readOffers(tx, ctx, now, false), merchants, choices };
}

export async function saveOffer(tx: Tx, ctx: MediaContext, input: OfferWrite, now: Date) {
	const { tenantId, scope } = ctx;
	// Serialize creates and edits under the same stable offer identity.
	await sql`select pg_advisory_xact_lock(hashtextextended(${'media-offer:' + input.id},0))`.execute(tx);
	const existing = await tx
		.selectFrom('mediaOffers')
		.selectAll()
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.where('id', '=', input.id)
		.executeTakeFirst();
	if ((existing?.revision ?? 0) !== input.revision) {
		if (existing?.currentVersionId === input.versionId) {
			const version = (await readOffers(tx, ctx, now, false)).find((v) => v.id === input.id);
			if (version && sameOfferTerms(input, version)) return false;
		}
		throw conflict();
	}
	const seller = await tx
		.selectFrom('auth.mediaMerchants')
		.select('id')
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.where('id', '=', input.merchantId)
		.where('approved', '=', true)
		.executeTakeFirst();
	if (!seller) throw invalid();
	const selected = await sql<
		OfferManagement['choices'][number]
	>`SELECT id,kind,title FROM media_sale_targets WHERE tenant_id=${tenantId} AND scope=${scope} AND id=ANY(${input.items.map((i) => i.id)}::uuid[]) AND (current OR EXISTS(
 SELECT FROM media_offer_items i WHERE i.offer_version_id=${existing?.currentVersionId ?? null} AND coalesce(i.media_version_id,i.playlist_version_id)=media_sale_targets.id))`.execute(
		tx,
	);
	const items = input.items.map((target) => {
		const match = selected.rows.find((s) => s.id === target.id && s.kind === target.kind);
		if (!match) throw invalid();
		return {
			id: uuid(),
			tenantId,
			scope,
			offerVersionId: input.versionId,
			mediaVersionId: target.kind === 'video' ? target.id : null,
			playlistVersionId: target.kind === 'playlist' ? target.id : null,
			title: match.title,
		};
	});
	if (!existing) {
		const fresh = await tx
			.insertInto('mediaOffers')
			.values({ id: input.id, tenantId, scope, currentVersionId: input.versionId })
			.onConflict((c) => c.doNothing())
			.returning('id')
			.executeTakeFirst();
		if (!fresh) throw conflict();
	} else {
		const saved = await tx
			.updateTable('mediaOffers')
			.set({ currentVersionId: input.versionId, updatedAt: now, revision: existing.revision + 1 })
			.where('id', '=', existing.id)
			.where('revision', '=', existing.revision)
			.returning('id')
			.executeTakeFirst();
		if (!saved) throw conflict();
	}
	const version = await tx
		.insertInto('mediaOfferVersions')
		.values({
			id: input.versionId,
			tenantId,
			scope,
			offerId: input.id,
			merchantId: input.merchantId,
			title: input.title,
			terms: input.terms,
			amountRappen: input.amountRappen,
			unit: input.unit,
			units: input.units,
			startsAt: input.startsAt ? new Date(input.startsAt) : null,
			endsAt: input.endsAt ? new Date(input.endsAt) : null,
		})
		.onConflict((c) => c.doNothing())
		.returning('id')
		.executeTakeFirst();
	if (!version) throw conflict();
	await tx.insertInto('mediaOfferItems').values(items).execute();
	return true;
}
export async function setSubscription(
	tx: Tx,
	{ tenantId, scope }: MediaContext,
	input: { id: string; revision: number; enabled: boolean },
	now: Date,
) {
	if (scope !== 'physio') throw invalid();
	const updated = await tx
		.updateTable('mediaOffers')
		.set({ practiceSubscription: input.enabled, revision: input.revision + 1, updatedAt: now })
		.where('id', '=', input.id)
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.where('revision', '=', input.revision)
		.$if(input.enabled, (q) =>
			q.where(
				'currentVersionId',
				'in',
				tx
					.selectFrom('mediaOfferVersions')
					.select('id')
					.where('unit', 'in', ['month', 'year'])
					.where('tenantId', '=', tenantId)
					.where('scope', '=', scope),
			),
		)
		.returning('id')
		.executeTakeFirst();
	if (!updated) throw conflict();
}
export async function pauseOffer(tx: Tx, { tenantId, scope }: MediaContext, input: OfferPause, now: Date) {
	const saved = await tx
		.updateTable('mediaOffers')
		.set({ paused: input.paused, revision: input.revision + 1, updatedAt: now })
		.where('id', '=', input.id)
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.where('revision', '=', input.revision)
		.returning('id')
		.executeTakeFirst();
	if (!saved) throw conflict();
}
