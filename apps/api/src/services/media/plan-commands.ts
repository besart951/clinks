import type { ChangePlan, NewPlan } from '@clinks/contracts/media-assignments';
import { type Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { uuid } from '../../crypto.ts';
import { forbidden } from '../../errors.ts';
import { changeMediaGrant, type GrantActor } from './grants.ts';
import { planOptions } from './plan-reads.ts';
import { readLibrarySettings } from './settings.ts';
import { planSelection } from '@clinks/domain/personal-plans';
import { changePlanWindow, validateDays } from './plan-duration.ts';
import { conflict } from './plan-operation.ts';
import { replacePlaylist } from './plan-playlist.ts';

type PlanWrite = { tx: Tx; actor: GrantActor; viewerId: string; planId: string; now: Date };
async function issuePlan(write: PlanWrite, input: NewPlan) {
	const { tx, actor: a, viewerId, planId, now } = write;
	const { scope } = a;
	if (!(await readLibrarySettings(tx, a.tenantId, scope)).personalAssignments) throw forbidden();
	const options = await planOptions(tx, a);
	if (!planSelection(input.targets, options)) throw conflict();
	const window = await validateDays(tx, a, input.startsOn, input.through, now, true);
	if (input.replaces) await changePlanWindow(tx, a, viewerId, input.replaces.planId, input.replaces.revision, now);
	const { rows } =
		await sql`INSERT INTO auth.media_plans(id,tenant_id,scope,viewer_id,instruction,starts_on,through) VALUES(${planId},${a.tenantId},${scope},${viewerId},${input.instruction},${input.startsOn},${input.through}) ON CONFLICT DO NOTHING RETURNING id`.execute(
			tx,
		);
	if (!rows.length) throw conflict();
	for (const [position, target] of input.targets.entries()) {
		const grantId = uuid();
		await changeMediaGrant(
			tx,
			{ ...a, actorId: null },
			{
				action: 'issue',
				operationId: uuid(),
				grantId,
				source: 'personal',
				sourceId: planId,
				viewerId: viewerId,
				target,
				...window,
			},
			now,
		);
		await sql`INSERT INTO auth.media_plan_items(id,tenant_id,scope,plan_id,position,grant_id) VALUES(${uuid()},${a.tenantId},${scope},${planId},${position},${grantId})`.execute(
			tx,
		);
	}
}

export async function applyPlan(write: PlanWrite, input: NewPlan | ChangePlan) {
	if ('targets' in input) return issuePlan(write, input);
	const { tx, actor, viewerId, planId, now } = write;
	switch (input.action) {
		case 'updatePlaylist':
			return replacePlaylist(tx, actor, viewerId, planId, input, now);
		case 'resend': {
			const { rows } =
				await sql`SELECT id FROM auth.media_plans WHERE id=${planId} AND scope=${actor.scope} AND viewer_id=${viewerId} AND revision=${input.revision} AND NOT revoked FOR UPDATE`.execute(
					tx,
				);
			if (!rows.length) throw conflict();
			return;
		}
		case 'extend':
			return changePlanWindow(tx, actor, viewerId, planId, input.revision, now, input.through);
		case 'revoke':
			return changePlanWindow(tx, actor, viewerId, planId, input.revision, now);
	}
}
