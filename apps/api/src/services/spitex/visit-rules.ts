import type { VisitRuleChange } from '@clinks/contracts/visit-rules';
import { type Tx } from '@clinks/db/scope';
import { reviewVisitRule, updateRules } from '@clinks/domain/visit-rules';
import { calendarDatesIn } from '@clinks/domain/zoned-day';
import { uuid } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import { appointmentChanged } from '../appointments/changes.ts';
import { mailedFromFields } from '../appointments/projection.ts';
import { audit } from '../audit.ts';
import type { Caller, Services, WithConfig } from '../context.ts';
import { PlanWrites } from './plan-writes.ts';
import { withPlanAccess } from './planning-access.ts';
import { conflict } from './plan-conflict.ts';
import { applyOccurrences, visitFields } from './visit-occurrences.ts';

type Dependencies = Pick<Services, 'db' | 'now'> & WithConfig<'WEB_ORIGIN'>;

async function confirmedChange(
	tx: Tx,
	tenantId: string,
	id: string,
	change: VisitRuleChange,
	timeZone: string,
	now: Date,
) {
	const need = await tx
		.selectFrom('spitex_visit_needs')
		.selectAll()
		.where('tenantId', '=', tenantId)
		.where('id', '=', id)
		.forUpdate()
		.executeTakeFirst();
	if (!need || need.retired) throw new ApiError(404, 'error.ws.not_found');

	const day = calendarDatesIn(timeZone);
	const visits =
		change.action.kind === 'revoke'
			? []
			: await tx
					.selectFrom('appointments')
					.selectAll()
					.where('tenantId', '=', tenantId)
					.where('partyId', '=', need.partyId)
					.where('kind', '=', 'spitex')
					.where('seriesId', '=', id)
					.orderBy('id')
					.forUpdate()
					.execute();

	const decision = reviewVisitRule(
		need,
		change,
		visits.map((row) => ({ ...row, start: row.startsAt.toISOString() })),
		day,
		day(now.toISOString()),
	);
	if ('error' in decision) {
		if (decision.error === 'past') throw new ApiError(400, 'error.validation');
		throw conflict();
	}
	return { need, selected: decision.selected };
}

export async function saveVisitRule(
	services: Dependencies,
	claims: AccessClaims,
	id: string,
	change: VisitRuleChange,
	caller: Caller,
) {
	return withPlanAccess(services, claims, 'visits', async (tx, scope, timeZone, role) => {
		const { tenantId, userId } = scope;
		const now = services.now();
		const { action } = change;
		const { need, selected } = await confirmedChange(tx, tenantId, id, change, timeZone, now);
		const edits = selected.map(({ row, date }) => ({
			row,
			date,
			edit: action.kind === 'edit' ? action : undefined,
			assignment: action.kind === 'assign' ? action : undefined,
		}));
		const changes = await applyOccurrences(
			tx,
			{ ...scope, timeZone, now },
			edits,
			action.kind === 'assign' ? action.userId : undefined,
		);
		const rules = updateRules(need.visitRules, action, uuid());
		await tx
			.updateTable('spitex_visit_needs')
			.set({ visitRules: JSON.stringify(rules), revision: need.revision + 1, updatedAt: now })
			.where('id', '=', id)
			.execute();

		const plan = new PlanWrites(services, { ...scope, timeZone }, role);
		let conflicts = 0;
		for (const { row, saved, blocked } of changes) {
			if (blocked) conflicts++;
			if (!saved) continue;
			const before = visitFields(row),
				after = visitFields(saved);
			await plan.changing(tx, 'appointments', row.id, before, after);
			if (!blocked && action.kind === 'edit')
				await appointmentChanged(
					tx,
					services,
					tenantId,
					mailedFromFields(row.id, before),
					mailedFromFields(row.id, after),
				);
		}
		await plan.record(tx);
		const changed = selected.length - conflicts;
		await audit(
			tx,
			{ tenantId, actorId: userId, target: id, action: 'spitex.rule.' + action.kind, meta: { changed, conflicts } },
			caller,
		);
		return { changed, conflicts };
	});
}
