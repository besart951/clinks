import type { CatalogQuery } from '@clinks/contracts/media-catalog';
import type { EditorialKind } from '@clinks/contracts/media-editorial';
import type { Caller, Services, WithConfig } from '../context.ts';
import type { MediaContext } from './access.ts';
import { catalogScope, publicPosterPrefix } from './catalog-access.ts';
import { publicCatalog } from './catalog.ts';
import { publicCatalogDetail } from './catalog-detail.ts';
import { readRendition } from './stores.ts';

type Dependencies = Pick<Services, 'db' | 'limiter' | 'mediaPostgres' | 'mediaStorage'> & WithConfig<'WEB_ORIGIN'>;

export function mediaCatalog(services: Dependencies) {
	return {
		page(ctx: MediaContext, caller: Caller, query: CatalogQuery) {
			return catalogScope(services, ctx, caller, (tx, settings) =>
				publicCatalog(tx, ctx, settings, query, services.config.WEB_ORIGIN),
			);
		},
		detail(ctx: MediaContext, caller: Caller, kind: EditorialKind, id: string) {
			return catalogScope(services, ctx, caller, (tx) => publicCatalogDetail(tx, ctx, kind, id));
		},
		async poster(ctx: MediaContext, caller: Caller, id: string) {
			const prefix = await catalogScope(services, ctx, caller, (tx) => publicPosterPrefix(tx, ctx, id));
			return readRendition(services, ctx, prefix, prefix.providerRef + 'poster.jpg');
		},
	};
}
