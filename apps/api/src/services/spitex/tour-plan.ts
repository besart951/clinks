import type { PlanCommand } from '@clinks/contracts/tour';
import type { Tx } from '@clinks/db/scope';
import { matchesSeries, planDelta } from '@clinks/domain/tour-changes';
import { calendarDateIn } from '@clinks/domain/zoned-day';
import { sql } from 'kysely';
import { ApiError } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Caller, Services } from '../context.ts';
import { withPlanAccess } from './planning-access.ts';
import { conflict } from './plan-conflict.ts';
import { checkClient } from './planning-client.ts';
import { applyPlanChanges, applyVisitChanges } from './tour-write.ts';

async function lockPlan(tx: Tx, tenantId: string, { changes, partyId, from, token }: PlanCommand, zone: string) {
	const ids = changes.map((c) => c.id);
	const needs = await tx
		.selectFrom('spitex_visit_needs')
		.selectAll()
		.where('tenantId', '=', tenantId)
		.where('id', 'in', ids)
		.orderBy('id')
		.forUpdate()
		.execute();

	if (!matchesSeries(changes, needs, tenantId, partyId)) throw conflict();
	const visits = await tx
		.selectFrom('appointments')
		.selectAll()
		.where('tenantId', '=', tenantId)
		.where('partyId', '=', partyId)
		.where('kind', '=', 'spitex')
		.where((e) => e.or([e('seriesId', 'in', ids), e('id', 'in', ids)]))
		.orderBy('id')
		.forUpdate()
		.execute();
	const delta = planDelta(
		changes,
		visits.map((v) => ({ ...v, start: v.startsAt.toISOString(), end: v.endsAt.toISOString() })),
		from,
		zone,
		needs,
	);
	if (!delta || (token !== null && token !== delta.summary.token)) throw conflict();

	return delta;
}

export function revisePlan(
	services: Pick<Services, 'db' | 'now'>,
	claims: AccessClaims,
	cmd: PlanCommand,
	caller: Caller,
) {
	return withPlanAccess(services, claims, 'tour', async (tx, scope, zone) => {
		const { tenantId } = scope;
		const { partyId, changes, from } = cmd;
		const now = services.now();
		if (from < calendarDateIn(now.toISOString(), zone)) throw new ApiError(400, 'error.validation');
		await checkClient(
			tx,
			partyId,
			changes.some((c) => !c.single),
		);

		const delta = await lockPlan(tx, tenantId, cmd, zone);
		if (cmd.token === null) return delta.summary;
		await sql`select set_config('clinks.tour_edit','on',true)`.execute(tx);

		await applyPlanChanges(tx, scope, cmd, caller, now);
		await applyVisitChanges(tx, scope.tenantId, partyId, delta.mutations, zone, now);
		return delta.summary;
	});
}
