import { entryText, type PlaylistEntry, viewerText, type EditorialDetails } from '@clinks/contracts/media-editorial';
import { sql } from 'kysely';
import { inScope, type Tx } from '@clinks/db/scope';
import type { MediaScope } from '@clinks/domain/media';
import type { EditorialKind } from '@clinks/contracts/media-editorial';
import {
	catalogItem,
	pageSize,
	type CatalogQuery,
	type CatalogDetail,
	type CatalogItem,
} from '@clinks/contracts/media-catalog';
import { webLink, publicRoutes } from '@clinks/contracts/public-links';
import type { Caller, Services } from '../context.ts';
import { enforceRateLimit } from '../../rate-limit.ts';
import { ApiError } from '../../errors.ts';

type Context = { tenantId: string; scope: MediaScope };
const absent = () => new ApiError(404, 'error.ws.not_found');
type CatalogSettings = { practice: string; name: string; sales: boolean };
export async function catalogScope<T>(
	services: Services,
	ctx: Context,
	caller: Caller,
	work: (tx: Tx, settings: CatalogSettings) => Promise<T>,
) {
	await enforceRateLimit(services.limiter, 'media-catalog:' + (caller.ip ?? 'unknown'), 300);
	return inScope(services.db, { tenantId: ctx.tenantId, userId: null }, async (tx) => {
		const row = await tx
			.selectFrom('mediaLibrarySettings as s')
			.innerJoin('tenants as t', 't.id', 's.tenantId')
			.select(['s.displayName as name', 't.name as practice', 's.sales'])
			.where('s.tenantId', '=', ctx.tenantId)
			.where('s.scope', '=', ctx.scope)
			.where('s.publicCatalog', '=', true)
			.executeTakeFirst();
		if (!row) throw absent();
		return work(tx, row);
	});
}
// Only the current, explicitly listed publication is addressable. A block hides all of its versions.
function listed(ctx: Context) {
	return sql`WITH listed AS (
 SELECT p.id,'video'::text AS kind,v.title,v.language,v.duration_seconds,p.free_playback AS free,true AS poster,p.details
 FROM media_editorial_assets a JOIN media_version_publications p ON p.id=a.current_version_id JOIN media_versions v ON v.id=p.id
 WHERE a.tenant_id=${ctx.tenantId} AND a.scope=${ctx.scope} AND NOT a.blocked AND p.public_listing
 UNION ALL
 SELECT pv.id,'playlist',pv.details->>'title',pv.details->>'language',coalesce((
 SELECT sum((v.duration_seconds::bigint*e.repetitions)+e.pause_seconds) FROM media_playlist_entries e JOIN media_versions v ON v.id=e.media_version_id WHERE e.playlist_version_id=pv.id
 ),0)::bigint,pv.free_playback,false,pv.details FROM media_playlists l JOIN media_playlist_versions pv ON pv.id=l.current_version_id
 WHERE l.tenant_id=${ctx.tenantId} AND l.scope=${ctx.scope} AND NOT l.blocked AND pv.public_listing
 )`;
}
type Translated = { texts: EditorialDetails['translations'] | null };
const projection = sql`details->'translations' as texts,id,kind,title,language,duration_seconds::float8 AS duration_seconds,free,poster,details->>'cover' as cover`;
export async function publicCatalog(
	tx: Tx,
	ctx: Context,
	settings: CatalogSettings,
	query: CatalogQuery,
	origin: string,
) {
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
	const rows = await sql<
		CatalogItem & Translated
	>`${cte} SELECT ${projection} FROM listed WHERE ${where} ORDER BY lower(title),kind,id LIMIT ${pageSize + 1} OFFSET ${(query.page - 1) * pageSize}`.execute(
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
		items: rows.rows.slice(0, pageSize).map((r) => catalogItem.parse({ ...r, translations: viewerText(r.texts) })),
		nextPage: rows.rows.length > pageSize ? query.page + 1 : null,
	};
}
type Clip = CatalogDetail['clips'][number];
export async function publicCatalogDetail(
	tx: Tx,
	ctx: Context,
	kind: EditorialKind,
	id: string,
): Promise<CatalogDetail> {
	const cte = listed(ctx);
	const { rows } = await sql<
		CatalogItem & Translated & { instructions: string; trailerId: string | null }
	>`${cte} SELECT ${projection},CASE WHEN free THEN details->>'instructions' ELSE '' END AS instructions,details->>'trailerVersionId' AS trailer_id FROM listed WHERE id=${id} AND kind=${kind}`.execute(
		tx,
	);
	const row = rows[0];
	if (!row) throw absent();
	const translations = viewerText(row.texts, row.free);
	const clips: Clip[] = [];
	let restrictedEntries = 0;
	if (row.free && kind === 'video')
		clips.push({
			versionId: id,
			translations,
			cover: row.cover,
			title: row.title,
			instructions: row.instructions,
			pauseSeconds: 0,
			repetitions: 1,
		});
	if (row.free && kind === 'playlist') {
		const entries = await sql<
			Translated & {
				versionId: string;
				title: string;
				instructions: string;
				pauseSeconds: number;
				repetitions: number;
				cover: string | null;
				entry: PlaylistEntry;
				language: string;
				allowed: boolean;
			}
		>`${cte} SELECT pv.details->'entries'->e.position as entry,l.details->>'language' as language,e.media_version_id AS version_id,l.details->'translations' as texts,l.title,l.details->>'cover' AS cover,l.details->>'instructions' AS instructions,e.pause_seconds,e.repetitions,coalesce(l.free,false) AS allowed
 FROM media_playlist_entries e JOIN media_playlist_versions pv on pv.id=e.playlist_version_id LEFT JOIN listed l ON l.id=e.media_version_id AND l.kind='video' WHERE e.tenant_id=${ctx.tenantId} AND e.scope=${ctx.scope} AND e.playlist_version_id=${id} ORDER BY e.position`.execute(
			tx,
		);
		for (const { allowed, cover, texts, language, entry, ...clip } of entries.rows) {
			if (allowed)
				clips.push({
					...clip,
					...(cover ? { cover } : {}),
					...entryText({ ...clip, language, translations: texts }, entry),
				});
			else restrictedEntries++;
		}
	}
	const trailer = row.trailerId
		? ((
				await sql<
					Clip & Translated
				>`${cte} SELECT id AS version_id,details->'translations' as texts,title,details->>'instructions' AS instructions,0 AS pause_seconds,1 AS repetitions FROM listed WHERE id=${row.trailerId} AND kind='video' AND free`.execute(
					tx,
				)
			).rows[0] ?? null)
		: null;
	function preview({ texts, ...clip }: Clip & Translated) {
		return { ...clip, translations: viewerText(texts, true) };
	}
	return {
		...catalogItem.parse(row),
		translations,
		instructions: row.instructions,
		clips,
		trailer: trailer ? preview(trailer) : null,
		restrictedEntries,
	};
}
export async function publicPosterPrefix(tx: Tx, ctx: Context, id: string) {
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
	if (!row) throw absent();
	return row;
}
