import { inScope, type Tx } from '@clinks/db/scope';
import { ApiError } from '../../errors.ts';
import { enforceRateLimit } from '../../rate-limit.ts';
import type { Caller, Services } from '../context.ts';
import type { MediaContext } from './access.ts';
import { sql } from 'kysely';
export const catalogNotFound = () => new ApiError(404, 'error.ws.not_found');
export type CatalogSettings = { practice: string; name: string; sales: boolean };
export async function catalogScope<T>(
	services: Pick<Services, 'db' | 'limiter'>,
	ctx: MediaContext,
	caller: Caller,
	work: (tx: Tx, settings: CatalogSettings) => Promise<T>,
) {
	await enforceRateLimit(services.limiter, 'media-catalog:' + (caller.ip ?? 'unknown'), 300);
	return inScope(
		services.db,
		{ tenantId: ctx.tenantId, userId: null },
		async (tx) => {
			const row = await tx
				.selectFrom('mediaLibrarySettings as s')
				.innerJoin('tenants as t', 't.id', 's.tenantId')
				.select(['s.displayName as name', 't.name as practice', 's.sales'])
				.where('s.tenantId', '=', ctx.tenantId)
				.where('s.scope', '=', ctx.scope)
				.where('s.publicCatalog', '=', true)
				.executeTakeFirst();
			if (!row) throw catalogNotFound();
			return work(tx, row);
		},
		{ readOnlySnapshot: true },
	);
}
export async function publicPosterPrefix(tx: Tx, ctx: MediaContext, id: string) {
	const row = await tx
		.selectFrom('mediaEditorialAssets as a')
		.innerJoin('mediaVersionPublications as p', 'p.id', 'a.currentVersionId')
		.innerJoin('auth.mediaSources as src', 'src.id', 'p.sourceVersionId')
		.select([
			'src.providerRef',
			'src.provider',
			sql<boolean>`exists(select from auth.media_copies c where c.id=src.id and c.status='ready')`.as('mirrored'),
		])
		.where('a.tenantId', '=', ctx.tenantId)
		.where('a.scope', '=', ctx.scope)
		.where('a.blocked', '=', false)
		.where('p.publicListing', '=', true)
		.where('p.id', '=', id)
		.where('src.provider', 'in', ['ch-s3-hls', 'ch-postgres-hls'])
		.executeTakeFirst();
	if (!row) throw catalogNotFound();
	return row;
}
