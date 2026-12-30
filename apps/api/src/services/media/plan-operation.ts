import { sql } from 'kysely';
import { type Tx } from '@clinks/db/scope';
import type { NewPlan, ChangePlan } from '@clinks/contracts/media-assignments';
import { hashSecret, sameBytes } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import { type GrantActor } from './grants.ts';

export const conflict = () => new ApiError(409, 'error.conflict');
export async function reserveOperation(
	tx: Tx,
	a: GrantActor,
	id: string,
	planId: string,
	recipient: string,
	input: NewPlan | ChangePlan,
) {
	const digest = hashSecret(JSON.stringify([recipient, planId, input]));
	const row = await sql<{
		id: string;
	}>`INSERT INTO auth.media_plan_operations(id,tenant_id,scope,plan_id,actor_id,digest) VALUES(${id},${a.tenantId},${a.scope},${planId},${a.actorId},${digest}) ON CONFLICT DO NOTHING RETURNING id`.execute(
		tx,
	);
	if (row.rows.length) return true;
	const {
		rows: [old],
	} = await sql<{
		digest: Buffer;
	}>`SELECT digest FROM auth.media_plan_operations WHERE id=${id} AND actor_id=${a.actorId} AND plan_id=${planId} AND scope=${a.scope}`.execute(
		tx,
	);
	if (!old || !sameBytes(old.digest, digest)) throw conflict();
	return false;
}
