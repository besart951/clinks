import {
	regions,
	type EditorialDetails,
	type EditorialIndex,
	type EditorialKind,
} from '@clinks/contracts/media-editorial';
import { type Tx } from '@clinks/db/scope';
import type { MediaScope } from '@clinks/domain/media';
import { sql } from 'kysely';
import { draftTable, editorialSources } from './editorial-reads.ts';

async function draftShelf(tx: Tx, tenantId: string, scope: MediaScope, kind: EditorialKind) {
	const versions = kind === 'video' ? sql`media_version_publications` : sql`media_playlist_versions`;
	return tx
		.selectFrom(draftTable(kind))
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.select([
			'id',
			'currentVersionId',
			'revision',
			'blocked',
			sql<boolean>`not exists (select from ${versions} p where p.id=current_version_id and draft=p.details)`.as(
				'unpublished',
			),
			sql<
				(string | null)[]
			>`array(select draft->'fields'->>'bodyRegion' union all select value->'fields'->>'bodyRegion' from jsonb_each(draft->'translations') union all select value->>'regions' from jsonb_array_elements(draft->'entries'))`.as(
				'regions',
			),
			sql<string>`draft ->> 'title'`.as('title'),
			sql<string | null>`draft->>'cover'`.as('cover'),
			sql<number>`jsonb_array_length(draft->'entries')`.as('count'),
			...(['publicListing', 'freePlayback', 'personalEligible', 'packageEligible'] as const).map((key) =>
				sql<boolean>`(draft->>${key}::text)::boolean`.as(key),
			),
		])
		.orderBy('updatedAt', 'desc')
		.execute();
}

async function draftsForIndex(tx: Tx, tenantId: string, scope: MediaScope) {
	const records: EditorialIndex['records'] = [];
	const suggestions: (string | null)[] = [];
	for (const kind of ['video', 'playlist'] as const) {
		const drafts = await draftShelf(tx, tenantId, scope, kind);
		for (const { regions, ...record } of drafts) {
			suggestions.push(...regions);
			records.push({ ...record, kind });
		}
	}
	return { records, regions: regions(suggestions) };
}

const visiblePublication = [
	'publicListing',
	'freePlayback',
	'personalEligible',
	'packageEligible',
	sql<string | null>`details ->> 'sourceVersionId'`.as('sourceVersionId'),
	sql<string | null>`details ->> 'cover'`.as('cover'),
	sql<boolean>`coalesce((details->>'inSubscription')::boolean,false)`.as('inSubscription'),
	sql<string>`details ->> 'instructions'`.as('instructions'),
	sql<EditorialDetails['translations']>`details -> 'translations'`.as('translations'),
	sql<EditorialDetails['fields']>`details -> 'fields'`.as('fields'),
	sql<string>`details ->> 'title'`.as('title'),
	sql<string>`details ->> 'language'`.as('language'),
] as const;

async function publicationsForIndex(tx: Tx, tenantId: string, scope: MediaScope) {
	const published: EditorialIndex['published'] = [];
	const videos = await tx
		.selectFrom('mediaVersionPublications')
		.select(['id', 'assetId as ownerId', ...visiblePublication])
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.orderBy('createdAt', 'desc')
		.execute();
	const playlists = await tx
		.selectFrom('mediaPlaylistVersions')
		.select(['id', 'playlistId as ownerId', ...visiblePublication])
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.orderBy('createdAt', 'desc')
		.execute();
	for (const [kind, rows] of [
		['video', videos],
		['playlist', playlists],
	] as const) {
		published.push(
			...rows.map(({ id, ownerId, cover, ...draft }) => ({
				id,
				ownerId,
				kind,
				draft: { ...draft, cover: cover ?? undefined },
			})),
		);
	}

	return published;
}

async function libraryOptions(tx: Tx, tenantId: string, scope: MediaScope) {
	const categories = await tx
		.selectFrom('mediaCategories')
		.select(['id', 'name', 'archived'])
		.where('scope', '=', scope)
		.where('tenantId', '=', tenantId)
		.orderBy('position')
		.execute();
	const config = await tx
		.selectFrom('mediaLibrarySettings')
		.select('publicCatalog')
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.executeTakeFirst();
	const activeSubscription =
		scope === 'physio' &&
		!!(await tx
			.selectFrom('mediaOffers')
			.select('id')
			.where('tenantId', '=', tenantId)
			.where('scope', '=', scope)
			.where('practiceSubscription', '=', true)
			.executeTakeFirst());
	return { categories, activeSubscription, publicCatalog: config?.publicCatalog ?? false };
}

/** Build index cards from projected fields. Full drafts and captions stay on their own endpoints. */
export async function readEditorialIndex(tx: Tx, tenantId: string, scope: MediaScope): Promise<EditorialIndex> {
	const drafts = await draftsForIndex(tx, tenantId, scope);
	const published = await publicationsForIndex(tx, tenantId, scope);
	const sources = await editorialSources(tx, tenantId, scope).orderBy('v.createdAt', 'desc').execute();
	const options = await libraryOptions(tx, tenantId, scope);
	return { ...drafts, published, sources, ...options };
}
