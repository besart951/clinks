import { readRendition } from './stores.ts';
import { sql } from 'kysely';
import { asTenantSystem, inScope, type Tx } from '@clinks/db/scope';
import type { MediaAction, MediaScope } from '@clinks/domain/media';
import {
	editorialDetails,
	regions,
	type EditorialDetails,
	type EditorialIndex,
	type EditorialKind,
	type EditorialRecord,
} from '@clinks/contracts/media-editorial';
import { ApiError, forbidden } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Services } from '../context.ts';
import { activeRole } from '../permissions.ts';
import { roleGrants } from '@clinks/domain/permissions';
import { mediaPermission } from '@clinks/domain/media';
import type { MemberScope } from '../permissions.ts';

export const draftTable = (kind: EditorialKind) => (kind === 'video' ? 'mediaEditorialAssets' : 'mediaPlaylists');
export function editorialScope<T>(
	s: Services,
	claims: AccessClaims,
	scope: MediaScope,
	action: MediaAction | 'read',
	fn: (tx: Tx, actor: MemberScope) => Promise<T>,
) {
	if (!claims.tenant_id) throw forbidden();
	const actor = { tenantId: claims.tenant_id, userId: claims.sub };
	return inScope(s.db, actor, async (tx) => {
		const allowed =
			action === 'read'
				? sql<boolean>`media_can(${scope}, 'edit') OR media_can(${scope}, 'publish')`
				: sql<boolean>`media_can(${scope},${action})`;
		const permissions = await tx.selectNoFrom(allowed.as('allowed')).executeTakeFirstOrThrow();
		if (!permissions.allowed) throw forbidden();
		return fn(tx, actor);
	});
}
export const noEditorialRecord = () => new ApiError(404, 'error.ws.not_found');
export async function readDraft(
	tx: Tx,
	tenantId: string,
	scope: MediaScope,
	kind: EditorialKind,
	id: string,
): Promise<EditorialRecord | null> {
	const row = await tx
		.selectFrom(draftTable(kind))
		.select(['id', 'blocked', 'revision', 'currentVersionId', 'draft'])
		.where('scope', '=', scope)
		.where('tenantId', '=', tenantId)
		.where('id', '=', id)
		.executeTakeFirst();
	return row ? { ...row, kind, draft: editorialDetails.parse(row.draft) } : null;
}
export function editorialSources(tx: Tx, tenantId: string, scope: MediaScope) {
	return tx
		.selectFrom('mediaVersions as v')
		.leftJoin('mediaVersionPublications as p', 'p.id', 'v.id')
		.where('p.id', 'is', null)
		.where('v.tenantId', '=', tenantId)
		.where('v.scope', '=', scope)
		.select(['v.id', 'v.assetId', 'v.scope', 'v.title', 'v.language', 'v.durationSeconds']);
}
export async function readEditorialIndex(tx: Tx, tenantId: string, scope: MediaScope): Promise<EditorialIndex> {
	const records: EditorialIndex['records'] = [];
	const suggestions: (string | null)[] = [];
	const published: EditorialIndex['published'] = [];
	for (const kind of ['video', 'playlist'] as const) {
		const versions = kind === 'video' ? sql`media_version_publications` : sql`media_playlist_versions`;
		const drafts = await tx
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
		records.push(
			...drafts.map(({ regions, ...r }) => {
				suggestions.push(...regions);
				return { ...r, kind };
			}),
		);
	}
	const vis = [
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
	const videos = await tx
		.selectFrom('mediaVersionPublications')
		.select(['id', 'assetId as ownerId', ...vis])
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.orderBy('createdAt', 'desc')
		.execute();
	const playlists = await tx
		.selectFrom('mediaPlaylistVersions')
		.select(['id', 'playlistId as ownerId', ...vis])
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
	const sources = await editorialSources(tx, tenantId, scope).orderBy('v.createdAt', 'desc').execute();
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
	return {
		activeSubscription,
		regions: regions(suggestions),
		sources,
		records,
		published,
		categories,
		publicCatalog: config?.publicCatalog ?? false,
	};
}
export async function readPublishedCaptions(
	tx: Tx,
	tenantId: string,
	scope: MediaScope,
	mediaVersionId: string,
): Promise<string | null> {
	const row = await tx
		.selectFrom('mediaVersionPublications')
		.innerJoin('mediaEditorialAssets', 'mediaEditorialAssets.id', 'mediaVersionPublications.assetId')
		.where('mediaVersionPublications.id', '=', mediaVersionId)
		.where('mediaVersionPublications.tenantId', '=', tenantId)
		.where('mediaVersionPublications.scope', '=', scope)
		.where('mediaEditorialAssets.blocked', '=', false)
		.select(sql<string>`details ->> 'captions'`.as('captions'))
		.executeTakeFirst();
	return row?.captions || null;
}
export async function withdrawalImpact(tx: Tx, actor: MemberScope, scope: MediaScope, kind: EditorialKind, id: string) {
	const role = await activeRole(tx, actor.tenantId, actor.userId);
	const mayOpen =
		roleGrants(role, mediaPermission(scope, 'assign')) &&
		roleGrants(role, scope === 'physio' ? 'physio.read' : 'spitex.read');
	return asTenantSystem(tx, actor, async (system) => {
		const target =
			kind === 'playlist'
				? sql`EXISTS (SELECT FROM media_playlist_versions v WHERE v.id=t.playlist_version_id AND v.playlist_id=${id})`
				: sql`EXISTS (
 SELECT FROM media_version_publications v WHERE v.asset_id=${id} AND (v.id=t.media_version_id OR EXISTS (SELECT FROM media_playlist_entries e WHERE e.playlist_version_id=t.playlist_version_id AND e.media_version_id=v.id)))`;
		const result = await sql<{ count: number; offers: number; paid: number }>`WITH targets AS (
 SELECT 'plan' AS source,plan_id AS id,tenant_id,scope,media_version_id,playlist_version_id FROM media_current_plan_targets
 UNION ALL SELECT 'offer',offer_id,tenant_id,scope,media_version_id,playlist_version_id FROM media_current_offer_targets
 UNION ALL SELECT 'paid',id,tenant_id,scope,media_version_id,playlist_version_id FROM auth.media_grants WHERE source='paid' AND ends_at>now() AND revoked_at IS NULL)
 SELECT (count(DISTINCT t.id) FILTER (WHERE t.source='plan'))::int AS count,
 (count(DISTINCT t.id) FILTER (WHERE t.source='offer'))::int AS offers,
 (count(DISTINCT t.id) FILTER (WHERE t.source='paid'))::int AS paid FROM targets t
 WHERE t.tenant_id=${actor.tenantId} AND t.scope=${scope} AND ${target}`.execute(system);
		const links = mayOpen
			? (
					await sql<{
						planId: string;
						recipientId: string;
						through: string;
					}>`SELECT DISTINCT t.plan_id,coalesce(v.party_id,v.user_id) AS recipient_id,p.through FROM media_current_plan_targets t
 JOIN auth.media_plans p ON p.id=t.plan_id JOIN auth.media_viewers v ON v.id=p.viewer_id
 WHERE t.tenant_id=${actor.tenantId} AND t.scope=${scope} AND ${target}
 AND ((v.scope='physio' AND EXISTS(SELECT FROM parties x JOIN party_roles r ON r.party_id=x.id WHERE x.id=v.party_id AND NOT x.archived AND r.role='patient'))
 OR (v.scope='spitex' AND EXISTS(SELECT FROM memberships m JOIN roles r ON r.id=m.role_id WHERE m.tenant_id=t.tenant_id AND m.user_id=v.user_id AND m.status='active' AND NOT m.platform_access AND (r.kind='administrator' OR r.permissions && ARRAY['spitex.read','spitex.own.read']::text[]))))
 ORDER BY p.through,t.plan_id LIMIT 100`.execute(system)
				).rows
			: [];
		return { ...result.rows[0]!, links };
	});
}

/** Recheck the editor's scope and the block on every playlist and segment request. */
export async function previewSource(s: Services, claims: AccessClaims, scope: MediaScope, id: string, file: string) {
	const result = await editorialScope(s, claims, scope, 'read', async (tx, actor) => {
		const { tenantId } = actor;
		const source = await editorialSources(tx, tenantId, scope)
			.leftJoin('mediaEditorialAssets as a', 'a.id', 'v.assetId')
			.where('v.id', '=', id)
			.where((eb) => eb.or([eb('a.blocked', '=', false), eb('a.id', 'is', null)]))
			.executeTakeFirst();
		if (!source) throw noEditorialRecord();
		const { rows } = await asTenantSystem(tx, actor, (system) =>
			sql<{ prefix: string; provider: string; mirrored: boolean }>`
 select s.provider_ref as prefix,s.provider,
 exists(select from auth.media_copies c where c.id=s.id and c.status='ready') as mirrored
 from auth.media_sources s where s.tenant_id=${tenantId} and s.scope=${scope} and s.id=${id}
 and s.provider in ('ch-s3-hls','ch-postgres-hls')`.execute(system),
		);
		if (!rows[0]) throw noEditorialRecord();
		return { ctx: { tenantId, scope }, store: rows[0] };
	});
	return readRendition(s, result.ctx, result.store, result.store.prefix + file);
}
