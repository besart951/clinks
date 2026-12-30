import { planView, type PlanView } from '@clinks/contracts/media-assignments';
import type { Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { uuid } from '../../crypto.ts';
import { forbidden } from '../../errors.ts';
import { authorizeSavedClip, availableSnapshot, type TrainingRef, type TrainingViewer } from './training-access.ts';
type Session = TrainingRef & { id: string; snapshot: PlanView; positionIndex: number; positionSeconds: number };

export async function programsWithProgress(tx: Tx, ctx: TrainingViewer, programs: PlanView[]) {
	if (ctx.scope !== 'physio' || !programs.length) return programs;
	const { rows } = await sql<
		Pick<Session, 'programId' | 'kind' | 'positionIndex' | 'positionSeconds' | 'id'> & Pick<PlanView, 'resumeClip'>
	>`SELECT id,program_id,kind,position_index,position_seconds,snapshot->'clips'->position_index AS resume_clip FROM auth.media_trainings t WHERE viewer_id=${ctx.viewerId} AND tenant_id=${ctx.tenantId} AND scope=${ctx.scope} AND program_id=ANY(${programs.map((p) => p.id)}::uuid[]) AND ${availableSnapshot}`.execute(
		tx,
	);

	const progress = new Map(rows.map((row) => [row.kind + '/' + row.programId, row]));
	return programs.map((p) => {
		const active = progress.get((p.access ?? 'personal') + '/' + p.id);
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

export async function startTraining(tx: Tx, ctx: TrainingViewer, program: PlanView, now: Date, resumeId?: string) {
	if (ctx.scope !== 'physio') throw forbidden();
	const kind = program.access ?? 'personal';
	if (resumeId) {
		const { rows } = await sql<Session>`SELECT id,program_id,kind,snapshot,position_index,position_seconds
 FROM auth.media_trainings t WHERE id=${resumeId} AND tenant_id=${ctx.tenantId} AND scope=${ctx.scope} AND viewer_id=${ctx.viewerId}
 AND ${availableSnapshot}`.execute(tx);
		const active = rows[0];
		if (!active) throw forbidden();
		if (active.kind !== kind || active.programId !== program.id) throw forbidden();
		const snapshot = planView.parse(active.snapshot);
		const clip = snapshot.clips[active.positionIndex];
		if (!clip) throw forbidden();
		await authorizeSavedClip(tx, ctx, active, clip, now);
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
	ctx: TrainingViewer,
	programId: string,
	id: string,
	index: number,
	seconds: number,
	now: Date,
) {
	const { rows } = await sql<
		TrainingRef & { clip: PlanView['clips'][number] | null }
	>`SELECT kind,program_id,snapshot->'clips'->${index}::int AS clip FROM auth.media_trainings
 WHERE id=${id} AND tenant_id=${ctx.tenantId} AND scope=${ctx.scope} AND viewer_id=${ctx.viewerId} AND program_id=${programId} FOR UPDATE`.execute(
		tx,
	);
	const active = rows[0];
	if (!active?.clip) throw forbidden();
	await authorizeSavedClip(tx, ctx, active, active.clip, now);
	await sql`UPDATE auth.media_trainings SET position_index=${index}, position_seconds=${seconds},revision=revision+1,updated_at=now()
 WHERE id=${id} AND viewer_id=${ctx.viewerId}`.execute(tx);
}
