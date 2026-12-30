import type { Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import type { MediaContext } from './access.ts';
import { pageSize, type CatalogPage, type CatalogQuery } from '@clinks/contracts/media-catalog';
import { catalogSummary, type ListedItem } from '@clinks/contracts/media-catalog-projection';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import type { CatalogSettings } from './catalog-access.ts';
import { listed, projection } from './catalog-listing.ts';
export async function publicCatalog(
	tx: Tx,
	ctx: MediaContext,
	settings: CatalogSettings,
	query: CatalogQuery,
	origin: string,
): Promise<CatalogPage> {
	const cte = listed(ctx);
	const where = sql.join(
		[
			sql`true`,
			...(query.q
				? [
						sql`(position(lower(${query.q}) in lower(title))>0 or exists(select from jsonb_each(details->'translations') t where position(lower(${query.q}) in lower(t.value->>'title'))>0))`,
					]
				: []),
			...(query.language ? [sql`language=${query.language}`] : []),
			...(query.category
				? [
						sql`(details->'categories') ? ${query.category} AND EXISTS (SELECT FROM media_categories g WHERE g.id=${query.category} AND g.tenant_id=${ctx.tenantId} AND g.scope=${ctx.scope} AND g.filterable AND NOT g.archived)`,
					]
				: []),
		],
		sql` AND `,
	);
	const rows =
		await sql<ListedItem>`${cte} SELECT ${projection} FROM listed WHERE ${where} ORDER BY lower(title),kind,id LIMIT ${pageSize + 1} OFFSET ${(query.page - 1) * pageSize}`.execute(
			tx,
		);
	const categories = await sql<{
		id: string;
		name: string;
	}>`${cte} SELECT c.id,c.name FROM media_categories c WHERE c.tenant_id=${ctx.tenantId} AND c.scope=${ctx.scope} AND c.filterable AND NOT c.archived AND EXISTS(SELECT FROM listed l WHERE (l.details->'categories') ? c.id::text) ORDER BY c.position,c.id`.execute(
		tx,
	);
	const languages = await sql<{
		language: string;
	}>`${cte} SELECT DISTINCT language FROM listed ORDER BY language`.execute(tx);
	const booking =
		ctx.scope === 'physio'
			? await tx
					.selectFrom('bookingSettings')
					.select(['slug', 'publicToken'])
					.where('tenantId', '=', ctx.tenantId)
					.where('enabled', '=', true)
					.executeTakeFirst()
			: null;
	return {
		...settings,
		bookingUrl: booking ? webLink(origin, publicRoutes.booking(booking.slug ?? booking.publicToken)) : null,
		categories: categories.rows,
		languages: languages.rows.map((r) => r.language),
		items: rows.rows.slice(0, pageSize).map(catalogSummary),
		nextPage: rows.rows.length > pageSize ? query.page + 1 : null,
	};
}
