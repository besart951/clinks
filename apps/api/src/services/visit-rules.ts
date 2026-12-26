import type { Selectable } from 'kysely';
import { inScope, type Tx } from '@clinks/db/scope';
import type { Database } from '@clinks/db/schema';
import type { VisitRuleChange } from '@clinks/contracts/visit-rules';
import { roleGrants } from '@clinks/domain/permissions';
import { calendarDatesIn } from '@clinks/domain/spitex-release';
import {
	confirmedVisits,
	rulesOn,
	updateRules,
	visitPreview,
	visitTimesOn,
	type Assignment,
	type DayEdit,
} from '@clinks/domain/visit-rules';
import { uuid } from '../crypto.ts';
import { ApiError, forbidden } from '../errors.ts';
import type { AccessClaims } from '../tokens.ts';
import { appointmentChanged, mailedFromFields } from './appointment-mail.ts';
import { audit } from './audit.ts';
import type { Caller, Services } from './context.ts';
import { activeRole, type PlanningScope } from './permissions.ts';
import { PlanWrites } from './plan-writes.ts';
import { eligibleTeam, reserveFailure } from './spitex-reserve.ts';
import { available } from './spitex-suggestions.ts';
import { reserveStaff } from './staff-lock.ts';

type Row = Selectable<Database['appointments']>;
type Context = PlanningScope & { plan?: PlanWrites; services: Services; timeZone: string };
const conflict = () => new ApiError(409, 'error.conflict');

function fields(row: Row) {
	return {
		...row,
		start: row.startsAt.toISOString(),
		end: row.endsAt.toISOString(),
		remindedAt: row.remindedAt?.toISOString() ?? null,
	};
}

async function applyOccurrence(tx: Tx, ctx: Context, row: Row, date: string, edit?: DayEdit, assignment?: Assignment) {
	const { tenantId, services, plan, timeZone } = ctx;
	const now = services.now();
	const times = edit ? visitTimesOn(edit, date, timeZone) : null;
	const startsAt = times ? new Date(times.start) : row.startsAt;
	const endsAt = times ? new Date(times.end) : row.endsAt;
	let assigneeId = row.assigneeId;
	let blocked = false;
	const wanted = assignment?.userId ?? assigneeId;
	if (wanted && (assignment || times)) {
		await reserveStaff(tx, tenantId, [wanted]);
		const eligibleUserIds = await eligibleTeam(tx, tenantId);
		const current = { ...row, startsAt, endsAt, assigneeId: null, eligibleUserIds, candidates: [], sourceLabel: null };
		const free =
			eligibleUserIds.includes(wanted) &&
			(await available(tx, ctx, timeZone, current, [wanted], now, row.id)).length > 0;
		if (free) assigneeId = wanted;
		else if (row.assigneeId) return { saved: row, blocked: true };
		else blocked = true;
	}
	const revision = row.revision + 1;
	const saved = await tx
		.updateTable('appointments')
		.set({
			...(times
				? {
						startsAt,
						endsAt,
						title: times.title,
						service: times.service,
						arrivalWindow: times.arrivalWindow,
						durationOnly: false,
						preferredTimes: assigneeId ? { start: times.start, end: times.end } : null,
					}
				: {}),
			assigneeId,
			revision,
			updatedAt: now,
			visitOrigin: JSON.stringify({ date, revision, conflict: blocked }),
		})
		.where('tenantId', '=', tenantId)
		.where('id', '=', row.id)
		.where('revision', '=', row.revision)
		.returningAll()
		.executeTakeFirst();
	if (!saved) throw conflict();
	await plan?.changing(tx, 'appointments', row.id, fields(row), fields(saved));
	return { saved, blocked };
}

/** Apply the saved rules to just the appointments added by the period trigger, before confirmations. */
export async function extendVisitRules(tx: Tx, ctx: Omit<Context, 'timeZone'>, needId: string, created: Row[]) {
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
	const result: Row[] = [];
	for (const row of created) {
		const date = row.visitOrigin?.date;
		if (!date || row.partyId !== need.partyId) {
			result.push(row);
			continue;
		}
		const { edit, assignment } = rulesOn(need.visitRules, date);
		result.push(
			edit || (assignment && !row.durationOnly)
				? (await applyOccurrence(tx, { ...ctx, timeZone }, row, date, edit, assignment)).saved
				: row,
		);
	}
	return result;
}

export async function saveVisitRule(
	services: Services,
	claims: AccessClaims,
	id: string,
	change: VisitRuleChange,
	caller: Caller,
) {
	const tenantId = claims.tenant_id,
		userId = claims.sub;
	if (!tenantId) throw forbidden();
	return inScope(services.db, { tenantId, userId }, async (tx) => {
		const tenant = await tx
			.selectFrom('tenants')
			.select(['timeZone', 'enabledModules'])
			.where('id', '=', tenantId)
			.forShare()
			.executeTakeFirst();
		const role = await activeRole(tx, tenantId, userId);
		if (
			!tenant?.enabledModules.includes('spitex') ||
			!role ||
			!roleGrants(role, 'spitex.read') ||
			!roleGrants(role, 'spitex.write') ||
			!roleGrants(role, 'calendar.write')
		)
			throw forbidden();
		const { timeZone } = tenant;
		const plan = new PlanWrites(services, { tenantId, userId, timeZone }, role);
		const need = await tx
			.selectFrom('spitex_visit_needs')
			.selectAll()
			.where('tenantId', '=', tenantId)
			.where('id', '=', id)
			.forUpdate()
			.executeTakeFirst();
		if (!need || need.retired) throw new ApiError(404, 'error.ws.not_found');
		if (need.revision !== change.revision) throw conflict();
		const { action } = change;
		const day = calendarDatesIn(timeZone),
			now = services.now(),
			today = day(now.toISOString());
		if (action.kind !== 'revoke' && action.from < today) throw new ApiError(400, 'error.validation');
		if (action.kind === 'revoke' && !need.visitRules?.assignments.some((r) => r.id === action.ruleId)) throw conflict();
		if (action.kind === 'assign' && !(await eligibleTeam(tx, tenantId)).includes(action.userId)) throw forbidden();
		const visits = await tx
			.selectFrom('appointments')
			.selectAll()
			.where('tenantId', '=', tenantId)
			.where('partyId', '=', need.partyId)
			.where('kind', '=', 'spitex')
			.where('seriesId', '=', id)
			.orderBy('id')
			.forUpdate()
			.execute();
		const preview = visitPreview(
			visits.map((r) => ({ ...r, start: r.startsAt.toISOString() })),
			action,
			day,
			today,
		);
		const selected = confirmedVisits(preview, change.visits);
		if (!selected) throw conflict();
		const rules = updateRules(need.visitRules, action, uuid());
		await tx
			.updateTable('spitex_visit_needs')
			.set({ visitRules: JSON.stringify(rules), revision: need.revision + 1, updatedAt: now })
			.where('id', '=', id)
			.execute();
		const ctx = { tenantId, userId, services, plan, timeZone };
		await reserveStaff(
			tx,
			tenantId,
			action.kind === 'assign'
				? [action.userId]
				: selected.flatMap(({ row }) => (row.assigneeId ? [row.assigneeId] : [])),
		);
		let conflicts = 0;
		for (const { row, date } of selected) {
			const { saved, blocked } = await applyOccurrence(
				tx,
				ctx,
				row,
				date,
				action.kind === 'edit' ? action : undefined,
				action.kind === 'assign' ? action : undefined,
			);
			if (blocked) conflicts++;
			else if (action.kind === 'edit') {
				await appointmentChanged(
					tx,
					services,
					tenantId,
					mailedFromFields(row.id, fields(row)),
					mailedFromFields(row.id, fields(saved)),
				);
			}
		}
		await plan.record(tx);
		const changed = selected.length - conflicts;
		await audit(
			tx,
			{ tenantId, actorId: userId, target: id, action: 'spitex.rule.' + action.kind, meta: { changed, conflicts } },
			caller,
		);
		return { changed, conflicts };
	}).catch(reserveFailure);
}
