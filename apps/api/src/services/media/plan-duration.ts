import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { type Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { uuid } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import { changeMediaGrant, type GrantActor } from './grants.ts';
import { readLibrarySettings } from './settings.ts';
import { canChangePlan, validPlanPeriod } from '@clinks/domain/personal-plans';
import { conflict } from './plan-operation.ts';

const invalid = () => new ApiError(400, 'error.validation');
export async function validateDays(
	tx: Tx,
	ctx: ViewerContext,
	start: string,
	through: string,
	now: Date,
	newPlan: boolean,
) {
	const { minDays, maxDays } = await readLibrarySettings(tx, ctx.tenantId, ctx.scope);
	const {
		rows: [r],
	} = await sql<{
		startsAt: Date;
		endsAt: Date;
		today: string;
	}>`SELECT
 ${start}::date::timestamp AT TIME ZONE time_zone AS starts_at,(${through}::date+1)::timestamp AT TIME ZONE time_zone AS ends_at,
 (${now}::timestamptz AT TIME ZONE time_zone)::date AS today FROM tenants WHERE id=${ctx.tenantId}`.execute(tx);
	if (
		!validPlanPeriod(start, through, { minDays, maxDays, today: r.today }, newPlan ? 'issue' : 'extend') ||
		r.endsAt <= now
	)
		throw invalid();
	return { startsAt: r.startsAt.toISOString(), endsAt: r.endsAt.toISOString() };
}
async function grants(tx: Tx, a: GrantActor, viewerId: string, id: string) {
	return tx
		.selectFrom('auth.mediaGrants')
		.select(['id', 'revision'])
		.where('viewerId', '=', viewerId)
		.where('scope', '=', a.scope)
		.where('source', '=', 'personal')
		.where('sourceId', '=', id)
		.where('revokedAt', 'is', null)
		.orderBy('id')
		.execute();
}
export async function changePlanWindow(
	tx: Tx,
	a: GrantActor,
	viewerId: string,
	planId: string,
	revision: number,
	now: Date,
	through?: string,
) {
	const {
		rows: [plan],
	} = await sql<{ startsOn: string; through: string; revision: number; revoked: boolean }>`
 SELECT starts_on,through,revision,revoked FROM auth.media_plans WHERE id=${planId} AND scope=${a.scope} AND viewer_id=${viewerId} FOR UPDATE`.execute(
		tx,
	);
	if (!plan || !canChangePlan(plan, revision, through)) throw conflict();
	const endsAt = through ? (await validateDays(tx, a, plan.startsOn, through, now, false)).endsAt : null;
	for (const g of await grants(tx, a, viewerId, planId)) {
		const key = { operationId: uuid(), grantId: g.id, revision: g.revision };
		await changeMediaGrant(
			tx,
			{ ...a, actorId: null },
			endsAt ? { ...key, action: 'extend', endsAt } : { ...key, action: 'revoke' },
			now,
		);
	}
	await sql`UPDATE auth.media_plans SET through=coalesce(${through ?? null}::date,through),revoked=${!through},revision=revision+1 WHERE id=${planId}`.execute(
		tx,
	);
}
