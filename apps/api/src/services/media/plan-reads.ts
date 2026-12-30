import { entryText, type PlaylistEntry, viewerText, type EditorialDetails } from '@clinks/contracts/media-editorial';
import { sql } from 'kysely';
import type { Tx } from '@clinks/db/scope';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import type { PlanDesk, PlanView, PlanTarget } from '@clinks/contracts/media-assignments';
import { ApiError, forbidden } from '../../errors.ts';
import { verifyRecipient, verifyTeam } from './viewer-identity.ts';

export type PlanRecipient = Awaited<ReturnType<typeof planRecipient>>;

export async function planRecipient(tx: Tx, ctx: ViewerContext, id: string, reserve: boolean) {
	if (ctx.scope === 'physio') {
		const patient = await tx
			.selectFrom('party_roles')
			.innerJoin('parties', 'parties.id', 'party_roles.partyId')
			.select('parties.id')
			.where('parties.id', '=', id)
			.where('parties.archived', '=', false)
			.where('role', '=', 'patient')
			.executeTakeFirst();
		if (!patient) throw forbidden();
		const addresses = await tx
			.selectFrom('party_contact_points')
			.select('value')
			.where('partyId', '=', id)
			.where('channel', '=', 'email')
			.execute();
		const viewer = await tx
			.selectFrom('auth.mediaViewers')
			.select(['id', 'email'])
			.where('scope', '=', 'physio')
			.where('partyId', '=', id)
			.where('verifiedAt', 'is not', null)
			.executeTakeFirst();
		// A changed or removed address keeps the desk open and plans revocable; only new deliveries need it current.
		const current = viewer?.email
			? await verifyRecipient(tx, id, viewer.email).then(
					() => true,
					(error: unknown) => {
						if (error instanceof ApiError) return false;
						throw error;
					},
				)
			: false;
		return {
			viewerId: viewer?.id,
			email: viewer?.email,
			current,
			addresses: [...new Set(addresses.map((x) => x.value.trim().toLowerCase()))],
		};
	}
	await verifyTeam(tx, ctx.tenantId, id);
	const user = await tx
		.selectFrom('users')
		.select('email')
		.where('id', '=', id)
		.where('emailVerifiedAt', 'is not', null)
		.executeTakeFirst();
	if (!user) throw forbidden();
	const query = tx.selectFrom('auth.mediaViewers').select('id').where('scope', '=', 'spitex').where('userId', '=', id);
	const viewer = reserve
		? await tx
				.insertInto('auth.mediaViewers')
				.values({ tenantId: ctx.tenantId, scope: ctx.scope, userId: id, partyId: null, email: null, verifiedAt: null })
				.onConflict((o) => o.columns(['tenantId', 'scope', 'userId']).doUpdateSet({ userId: id }))
				.returning('id')
				.executeTakeFirstOrThrow()
		: await query.executeTakeFirst();
	return { viewerId: viewer?.id, email: user.email, current: true, addresses: [user.email] };
}
export async function planOptions(tx: Tx, ctx: ViewerContext) {
	const { rows } = await sql<PlanDesk['options'][number]>`SELECT 'video' AS kind,p.id,p.details->>'title' AS title
 FROM media_version_publications p JOIN media_editorial_assets a ON a.current_version_id=p.id
 WHERE p.tenant_id=${ctx.tenantId} AND p.scope=${ctx.scope} AND p.personal_eligible AND NOT a.blocked
 UNION ALL SELECT 'playlist',p.id,p.details->>'title' FROM media_playlist_versions p JOIN media_playlists a ON a.current_version_id=p.id
 WHERE p.tenant_id=${ctx.tenantId} AND p.scope=${ctx.scope} AND p.personal_eligible AND NOT a.blocked
 ORDER BY title,id`.execute(tx);
	return rows;
}
export async function readPlans(
	tx: Tx,
	ctx: ViewerContext,
	viewerId: string,
	portal: boolean,
	now: Date,
): Promise<PlanView[]> {
	const { rows: plans } = await sql<
		Omit<PlanView, 'targets' | 'clips' | 'position'> & { positionIndex: number | null; positionSeconds: number | null }
	>`
 SELECT p.id,p.revision,p.starts_on,p.through,p.revoked,p.instruction,p.position_index,p.position_seconds FROM auth.media_plans p
 WHERE p.tenant_id=${ctx.tenantId} AND p.scope=${ctx.scope} AND p.viewer_id=${viewerId} AND (${!portal} OR NOT p.revoked)
 ORDER BY p.starts_on DESC,p.created_at DESC`.execute(tx);
	if (!plans.length) return [];
	const ids = plans.map((p) => p.id);
	type Clip = PlanView['clips'][number];
	const { rows } = await sql<
		Clip & {
			entry: PlaylistEntry | null;
			language: string;
			planId: string;
			position: number;
			kind: PlanTarget['kind'];
			targetId: string;
			targetCover: string | null;
			targetTitle: string;
			targetTexts: EditorialDetails['translations'] | null;
			texts: EditorialDetails['translations'] | null;
		}
	>`
 SELECT l.details->'entries'->e.position as entry, v.details->>'language' as language,i.plan_id,i.position,CASE WHEN l.id IS NULL THEN 'video' ELSE 'playlist' END kind,coalesce(l.id,v.id) target_id,
 coalesce(l.details,v.details)->>'title' target_title,coalesce(l.details,v.details)->'translations' target_texts,v.details->'translations' texts,coalesce(l.details,v.details)->>'cover' target_cover,v.details->>'cover' cover,v.id version_id,v.details->>'title' title,v.details->>'instructions' instructions,
 l.id playlist_version_id,coalesce(e.pause_seconds,0) pause_seconds,coalesce(e.repetitions,1) repetitions
 FROM auth.media_plan_items i JOIN auth.media_grants g ON g.id=i.grant_id
 LEFT JOIN media_playlist_versions l ON l.id=g.playlist_version_id LEFT JOIN media_playlists a ON a.id=l.playlist_id
 LEFT JOIN media_playlist_entries e ON e.playlist_version_id=l.id
 JOIN media_version_publications v ON v.id=coalesce(g.media_version_id,e.media_version_id)
 JOIN media_editorial_assets video ON video.id=v.asset_id
 WHERE i.plan_id=ANY(${ids}::uuid[]) AND (${!portal} OR (g.revoked_at IS NULL AND g.starts_at<=${now} AND g.ends_at>${now} AND NOT video.blocked AND v.personal_eligible AND (l.id IS NULL OR (NOT a.blocked AND l.personal_eligible))))
 ORDER BY i.plan_id,i.position,e.position`.execute(tx);
	const results = new Map(
		plans.map(({ positionIndex, positionSeconds, ...p }) => [
			p.id,
			{
				...p,
				targets: [] as PlanView['targets'],
				clips: [] as Clip[],
				position:
					positionIndex !== null && positionSeconds !== null
						? { index: positionIndex, seconds: positionSeconds }
						: null,
			},
		]),
	);
	for (const {
		planId,
		kind,
		targetId,
		targetTitle,
		targetTexts,
		texts,
		language,
		entry,
		targetCover,
		position: _,
		...clip
	} of rows) {
		const p = results.get(planId)!;
		if (!p.targets.some((t) => t.id === targetId))
			p.targets.push({
				kind,
				id: targetId,
				title: targetTitle,
				translations: viewerText(targetTexts),
				cover: targetCover,
			});
		p.clips.push({ ...clip, ...entryText({ ...clip, language, translations: texts }, entry) });
	}
	return [...results.values()].filter((p) => !portal || p.clips.length > 0);
}
