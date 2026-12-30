import { currentOffer } from './offer-queries.ts';
import { sql } from 'kysely';
import type { Tx } from '@clinks/db/scope';
import { sameOfferTerms, type OfferManagement, type OfferWrite, type OfferPause } from '@clinks/contracts/media-offers';
import { ApiError } from '../../errors.ts';
import { uuid } from '../../crypto.ts';
import type { MediaContext } from './access.ts';

const conflict = () => new ApiError(409, 'error.conflict');
const invalid = () => new ApiError(400, 'error.validation');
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
			const version = await currentOffer(tx, ctx, input.versionId, now);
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
