import {
	offerWrite,
	sameOfferTerms,
	type OfferManagement,
	type OfferPause,
	type OfferView,
	type OfferWrite,
} from '@clinks/contracts/media-offers';
import { mediaPermission, type MediaScope } from '@clinks/domain/media';
import type { ApiClient } from './api-client.ts';
import type { WorkspaceCache } from './database.ts';
import { allowedCaller, mockError, type RequestContext } from './repository.ts';

export interface MediaOffersRepository {
	list(scope: MediaScope): Promise<OfferManagement>;
	save(scope: MediaScope, input: OfferWrite): Promise<OfferManagement>;
	pause(scope: MediaScope, input: OfferPause): Promise<OfferManagement>;
}
export function mediaOffersRepository(
	api: ApiClient | null,
	db: WorkspaceCache,
	ctx: RequestContext,
): MediaOffersRepository {
	const base = (scope: MediaScope) => '/media/' + scope + '/offers';
	if (api)
		return {
			list: (s) => api.request('GET', base(s)),
			save: (s, input) => api.request('PUT', base(s), input),
			pause: (s, input) => api.request('PUT', base(s) + '/pause', input),
		};
	function library(scope: MediaScope) {
		const { tenantId } = allowedCaller(ctx, mediaPermission(scope, 'sell'));
		if (!ctx.booked(scope)) throw mockError(ctx, 'forbidden', 'error.forbidden');
		const merchant = { id: tenantId, seller: db.table('tenants').find((t) => t.id === tenantId)!.name };
		const editorial = db.table('mediaEditorial').find((r) => r.scope === scope && r.tenantId === tenantId);
		const eligible = (id: string) =>
			editorial?.published.some(
				(v) =>
					v.id === id && v.draft.packageEligible && editorial.records.some((r) => r.id === v.ownerId && !r.blocked),
			);
		const choices = (editorial?.published ?? [])
			.filter(
				(v) =>
					eligible(v.id) &&
					editorial?.records.some((r) => r.currentVersionId === v.id) &&
					v.draft.entries.every((e) => eligible(e.mediaVersionId)),
			)
			.map((v) => ({ id: v.id, title: v.draft.title, kind: v.kind }));
		const rows = db.table('mediaOffers').filter((r) => r.tenantId === tenantId && r.scope === scope);
		const view = (): OfferManagement => ({
			choices,
			merchants: [merchant],
			offers: rows.map((r) => r.versions.at(-1)!),
		});
		return { tenantId, merchant, choices, rows, view, eligible };
	}
	return {
		list: (s) => db.request(() => library(s).view()),
		save: (scope, input) =>
			db.request(() => {
				const lib = library(scope);
				const row = lib.rows.find((r) => r.id === input.id),
					previous = row?.versions.at(-1);
				if ((previous?.revision ?? 0) !== input.revision) {
					if (previous && sameOfferTerms(input, previous)) return lib.view();
					throw mockError(ctx, 'conflict', 'error.conflict');
				}
				if (!offerWrite.safeParse(input).success || input.merchantId !== lib.merchant.id)
					throw mockError(ctx, 'validation', 'error.validation');
				if (
					db
						.table('mediaOffers')
						.some((r) => r.versions.some((v) => v.versionId === input.versionId) || (!row && r.id === input.id))
				)
					throw mockError(ctx, 'conflict', 'error.conflict');
				const items = input.items.map((i) => {
					const item =
						lib.choices.find((c) => c.id === i.id && c.kind === i.kind) ??
						previous?.items.find((c) => c.id === i.id && c.kind === i.kind && lib.eligible(c.id));
					if (!item) throw mockError(ctx, 'validation', 'error.validation');
					return item;
				});
				const next: OfferView = {
					...input,
					revision: input.revision + 1,
					paused: previous?.paused ?? false,
					checkoutReady: false,
					seller: lib.merchant.seller,
					items,
				};
				if (row) row.versions.push(next);
				else db.table('mediaOffers').push({ id: input.id, scope, tenantId: lib.tenantId, versions: [next] });
				return library(scope).view();
			}, ['mediaOffers']),
		pause: (scope, input) =>
			db.request(() => {
				const lib = library(scope);
				const latest = lib.rows.find((r) => r.id === input.id)?.versions.at(-1);
				if (!latest || latest.revision !== input.revision) throw mockError(ctx, 'conflict', 'error.conflict');
				latest.revision++;
				latest.paused = input.paused;
				return lib.view();
			}, ['mediaOffers']),
	};
}
