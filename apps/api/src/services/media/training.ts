import { subscriptionAccess } from './subscriptions.ts';
import { sql } from 'kysely';
import type { Tx } from '@clinks/db/scope';
import { planView, type PlanView } from '@clinks/contracts/media-assignments';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { forbidden } from '../../errors.ts';
import { uuid } from '../../crypto.ts';

type Access = ViewerContext & { viewerId: string };
type Session = {
	id: string;
	programId: string;
	kind: 'personal' | 'subscription';
	snapshot: PlanView;
	positionIndex: number;
	positionSeconds: number;
};

async function session(tx: Tx, ctx: Access, id: string) {
	const result =
		await sql<Session>`SELECT id,program_id,kind,snapshot,position_index,position_seconds FROM auth.media_trainings
 WHERE id=${id} AND tenant_id=${ctx.tenantId} AND scope=${ctx.scope} AND viewer_id=${ctx.viewerId}`.execute(tx);
	if (!result.rows[0]) throw forbidden();
	return result.rows[0];
}

// Bind the request to the selected programme. Another free or paid grant must
// never override a revoked programme, a disabled library or a suspended video.
export async function trainingAccess(
	tx: Tx,
	ctx: Access,
	id: string,
	clip: { versionId: string; playlistVersionId?: string | null },
	now: Date,
) {
	const row = await session(tx, ctx, id);
	const playlist = clip.playlistVersionId ?? null;
	if (!row.snapshot.clips.some((c) => c.versionId === clip.versionId && c.playlistVersionId === playlist))
		throw forbidden();
	if (row.kind === 'subscription') return subscriptionAccess(tx, ctx, clip.versionId, playlist, now);
	const { rows } = await sql<{ endsAt: Date }>`SELECT g.ends_at
 FROM auth.media_plans p JOIN auth.media_plan_items i ON i.plan_id=p.id
 JOIN auth.media_grants g ON g.id=i.grant_id
 JOIN media_library_settings s ON s.tenant_id=p.tenant_id AND s.scope=p.scope
 JOIN media_version_publications v ON v.id=${clip.versionId} AND v.tenant_id=p.tenant_id AND v.scope=p.scope
 JOIN media_editorial_assets a ON a.id=v.asset_id
 LEFT JOIN media_playlist_versions original ON original.id=${playlist}::uuid
 LEFT JOIN media_playlists l ON l.id=original.playlist_id
 LEFT JOIN media_playlist_versions assigned ON assigned.id=g.playlist_version_id
 WHERE p.tenant_id=${ctx.tenantId} AND p.scope=${ctx.scope} AND p.viewer_id=${ctx.viewerId} AND p.id=${row.programId}
 AND NOT p.revoked AND s.personal_assignments AND NOT a.blocked AND v.personal_eligible
 AND g.viewer_id=p.viewer_id AND g.source='personal' AND g.revoked_at IS NULL AND g.starts_at<=${now} AND g.ends_at>${now}
 AND ((${playlist}::uuid IS NULL AND g.media_version_id=v.id) OR
 (original.personal_eligible AND NOT l.blocked AND assigned.playlist_id=original.playlist_id AND assigned.personal_eligible AND EXISTS(SELECT FROM media_playlist_entries e WHERE e.playlist_version_id=original.id AND e.media_version_id=v.id)))`.execute(
		tx,
	);
	if (!rows[0]) throw forbidden();
	return { allowed: true as const, validUntil: rows[0].endsAt };
}

export async function programsWithProgress(tx: Tx, ctx: Access, programs: PlanView[]) {
	if (ctx.scope !== 'physio') return programs;
	const { rows } = await sql<
		Pick<Session, 'programId' | 'kind' | 'positionIndex' | 'positionSeconds' | 'id'> & Pick<PlanView, 'resumeClip'>
	>`SELECT id,program_id,kind,position_index,position_seconds,snapshot->'clips'->position_index AS resume_clip FROM auth.media_trainings WHERE viewer_id=${ctx.viewerId} AND tenant_id=${ctx.tenantId} AND scope=${ctx.scope}`.execute(
		tx,
	);
	return programs.map((p) => {
		const active = rows.find((r) => r.programId === p.id && r.kind === (p.access ?? 'personal'));
		return active
			? {
					...p,
					trainingId: active.id,
					resumeClip: active.resumeClip,
					position: { index: active.positionIndex, seconds: active.positionSeconds },
				}
			: p;
	});
}

export async function startTraining(tx: Tx, ctx: Access, program: PlanView, now: Date, resumeId?: string) {
	if (ctx.scope !== 'physio') throw forbidden();
	const kind = program.access ?? 'personal';
	if (resumeId) {
		const active = await session(tx, ctx, resumeId);
		if (active.kind !== kind || active.programId !== program.id) throw forbidden();
		const snapshot = planView.parse(active.snapshot);
		const clip = snapshot.clips[active.positionIndex];
		if (!clip) throw forbidden();
		await trainingAccess(tx, ctx, resumeId, clip, now);
		return {
			...snapshot,
			trainingId: resumeId,
			position: { index: active.positionIndex, seconds: active.positionSeconds },
		};
	}
	if (program.resumeOnly || !program.clips.length) throw forbidden();
	const id = uuid();
	const data = {
		...program,
		targets: program.targets.map((t) => ({ ...t, cover: undefined })),
		clips: program.clips.map((c) => ({ ...c, cover: undefined })),
		position: null,
		trainingId: undefined,
	};
	await sql`INSERT INTO auth.media_trainings (id,tenant_id,scope,viewer_id,program_id,kind,snapshot)
 VALUES(${id},${ctx.tenantId},${ctx.scope},${ctx.viewerId},${program.id},${kind},${JSON.stringify(data)}::jsonb)
 ON CONFLICT(tenant_id,scope,viewer_id,kind,program_id) DO UPDATE SET id=excluded.id,snapshot=excluded.snapshot,position_index=0,position_seconds=0,updated_at=now(),revision=media_trainings.revision+1`.execute(
		tx,
	);
	return { ...program, position: null, trainingId: id };
}

export async function saveTraining(
	tx: Tx,
	ctx: Access,
	programId: string,
	id: string,
	index: number,
	seconds: number,
	now: Date,
) {
	const active = await session(tx, ctx, id);
	const clip = active.snapshot.clips[index];
	if (active.programId !== programId || !clip) throw forbidden();
	await trainingAccess(tx, ctx, id, clip, now);
	await sql`UPDATE auth.media_trainings SET position_index=${index}, position_seconds=${seconds},revision=revision+1,updated_at=now()
 WHERE id=${id} AND viewer_id=${ctx.viewerId}`.execute(tx);
}
