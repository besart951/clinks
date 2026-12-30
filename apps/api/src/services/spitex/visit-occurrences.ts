import type { Database } from '@clinks/db/schema';
import { type Tx } from '@clinks/db/scope';
import { proposedVisit, rulesOn, type Assignment, type DayEdit } from '@clinks/domain/visit-rules';
import type { Selectable } from 'kysely';
import { forbidden } from '../../errors.ts';
import type { Services } from '../context.ts';
import { type PlanningScope } from '../permissions.ts';
import { reserveStaff } from '../staff-lock.ts';
import { eligibleTeam } from './planning-team.ts';
import { available } from './staff-availability.ts';
import { conflict } from './plan-conflict.ts';

type Row = Selectable<Database['appointments']>;
type Context = PlanningScope & { timeZone: string; now: Date };
type Change = { row: Row; date: string; edit?: DayEdit; assignment?: Assignment };

export function visitFields(row: Row) {
	return {
		...row,
		start: row.startsAt.toISOString(),
		end: row.endsAt.toISOString(),
		remindedAt: row.remindedAt?.toISOString() ?? null,
	};
}

/** Serialize each member once for the entire batch, in staff order. Availability is still
 * rechecked for each visit, including visits assigned earlier in the same transaction. */
export async function applyOccurrences(tx: Tx, ctx: Context, changes: Change[], required?: string) {
	const staff = changes.flatMap(({ assignment, row }) => {
		const wanted = assignment?.userId ?? row.assigneeId;
		return wanted ? [wanted] : [];
	});
	if (required) staff.push(required);
	await reserveStaff(tx, ctx.tenantId, staff);
	const team = staff.length ? await eligibleTeam(tx, ctx.tenantId) : [];
	if (required && !team.includes(required)) throw forbidden();
	const results = [];
	for (const change of changes) results.push(await applyOccurrence(tx, ctx, team, change));
	return results;
}

async function applyOccurrence(tx: Tx, ctx: Context, eligibleUserIds: string[], change: Change) {
	const { row, date, edit, assignment } = change;
	const { tenantId, now, timeZone } = ctx;
	const proposal = proposedVisit(visitFields(row), date, timeZone, edit, assignment);
	const { wanted } = proposal;
	const startsAt = new Date(proposal.start);
	const endsAt = new Date(proposal.end);
	let free = false;
	if (wanted && eligibleUserIds.includes(wanted)) {
		const current = { ...row, startsAt, endsAt, assigneeId: null, eligibleUserIds, candidates: [], sourceLabel: null };
		free = (await available(tx, ctx, timeZone, current, [wanted], now, row.id)).length > 0;
	}
	const transition = proposal.resolve(free ? wanted : null);
	if (!transition) return { row, saved: null, blocked: true };
	const { times, visitOrigin, ...patch } = transition;
	const saved = await tx
		.updateTable('appointments')
		.set({
			...patch,
			...(times
				? { startsAt, endsAt, title: times.title, service: times.service, arrivalWindow: times.arrivalWindow }
				: {}),
			updatedAt: now,
			visitOrigin: JSON.stringify(visitOrigin),
		})
		.where('tenantId', '=', tenantId)
		.where('id', '=', row.id)
		.where('revision', '=', row.revision)
		.returningAll()
		.executeTakeFirst();
	if (!saved) throw conflict();

	return { row, saved, blocked: visitOrigin.conflict };
}

/** Apply the saved rules to just the appointments added by the period trigger, before confirmations. */
export async function extendVisitRules(
	tx: Tx,
	ctx: PlanningScope & { services: Pick<Services, 'now'> },
	needId: string,
	created: Row[],
) {
	if (!created.length) return created;
	const need = await tx
		.selectFrom('spitex_visit_needs')
		.select(['visitRules', 'partyId'])
		.where('tenantId', '=', ctx.tenantId)
		.where('id', '=', needId)
		.executeTakeFirst();
	if (!need?.visitRules) return created;
	const { timeZone } = await tx
		.selectFrom('tenants')
		.select('timeZone')
		.where('id', '=', ctx.tenantId)
		.executeTakeFirstOrThrow();

	const pending: Change[] = [];
	for (const row of created) {
		const date = row.visitOrigin?.date;
		if (!date || row.partyId !== need.partyId) continue;
		const { edit, assignment } = rulesOn(need.visitRules, date);
		if (edit || (assignment && !row.durationOnly)) pending.push({ row, date, edit, assignment });
	}
	if (!pending.length) return created;
	const results = await applyOccurrences(tx, { ...ctx, timeZone, now: ctx.services.now() }, pending);
	const updated = new Map(results.map(({ row, saved }) => [row.id, saved]));
	return created.map((row) => updated.get(row.id) ?? row);
}
