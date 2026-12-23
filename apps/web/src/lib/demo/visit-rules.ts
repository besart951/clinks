import { visitRuleChange, type VisitRuleChange } from '@clinks/contracts/visit-rules';
import {
	confirmedVisits,
	updateRules,
	visitPreview,
	visitTimesOn,
	type DayEdit,
	type Assignment,
} from '@clinks/domain/visit-rules';
import { calendarDatesIn } from '@clinks/domain/spitex-release';
import { suggestStaff, visitPeriod, visitWeeks } from '@clinks/domain/spitex-suggestions';
import { newId, type UserId } from '@clinks/domain/ids';
import type { Appointment } from '@clinks/domain/appointments';
import type { WorkspaceCache } from '../data/database.ts';
import { appendAudit, type RequestContext } from '../data/repository.ts';
import { allowedCaller, mockError } from './repository.ts';
import { MockPlanNotices } from './plan-notices.ts';
import { eligibleTeam } from './spitex-reserve.ts';
import type { DemoBookingStore } from './booking-state.ts';
import { demoWeek } from './duty-week.ts';

export function applyDemoRule(
	db: WorkspaceCache,
	bookings: DemoBookingStore | undefined,
	visit: Appointment,
	date: string,
	edit?: DayEdit,
	assignment?: Assignment,
) {
	const { tenantId } = visit;
	const team = eligibleTeam(db, tenantId);
	const zone = db.table('tenants').find((t) => t.id === tenantId)!.timeZone;
	const times = edit ? visitTimesOn(edit, date, zone) : null;
	const next = { ...visit, ...times };
	const wanted = assignment?.userId ?? visit.assigneeId;
	let conflict = false;
	if (wanted) {
		const period = visitPeriod(next.start, next.end, zone);
		const rows = db.table('appointments').filter((a) => a.tenantId === tenantId && a.id !== visit.id);
		const weeks = [...visitWeeks(period)].map((week) => demoWeek(db, tenantId, week));
		const choices = suggestStaff(
			{
				revision: visit.revision,
				status: visit.status,
				assigneeId: null,
				reserveState: null,
				sourceLabel: null,
				candidates: [],
				eligibleUserIds: team,
			},
			period,
			weeks,
			rows,
		);
		conflict =
			!choices.some((p) => p.userId === wanted) || !!bookings?.reservedDuring(tenantId, period, rows).has(wanted);
		if (conflict && visit.assigneeId) return false;
		if (!conflict) next.assigneeId = wanted as UserId;
	}
	if (times) {
		next.durationOnly = false;
		next.preferredTimes = next.assigneeId ? { start: times.start, end: times.end } : null;
	}
	const revision = visit.revision + 1;
	Object.assign(visit, next, {
		revision,
		updatedAt: new Date().toISOString(),
		visitOrigin: { date, revision, conflict },
	});
	return !conflict;
}

export function demoSaveRule(
	db: WorkspaceCache,
	ctx: RequestContext,
	bookings: DemoBookingStore,
	id: string,
	input: VisitRuleChange,
) {
	const { tenantId, actorId } = allowedCaller(ctx, 'calendar.write');
	if (!ctx.can('spitex.read') || !ctx.can('spitex.write') || !ctx.booked('spitex'))
		throw mockError(ctx, 'forbidden', 'error.forbidden');
	const parsed = visitRuleChange.safeParse(input);
	if (!parsed.success) throw mockError(ctx, 'validation', 'error.validation');
	const { action, revision, visits } = parsed.data;
	const need = db.table('visitNeeds').find((n) => n.tenantId === tenantId && n.id === id);
	if (!need || need.retired || need.revision !== revision) throw mockError(ctx, 'conflict', 'error.conflict');
	if (action.kind === 'assign' && !eligibleTeam(db, tenantId).some((uid) => uid === action.userId))
		throw mockError(ctx, 'forbidden', 'error.forbidden');
	const day = calendarDatesIn(db.table('tenants').find((t) => t.id === tenantId)!.timeZone);
	const today = day(new Date().toISOString());
	if (action.kind !== 'revoke' && action.from < today) throw mockError(ctx, 'validation', 'error.validation');
	const rows = db
		.table('appointments')
		.filter((a) => a.kind === 'spitex' && a.tenantId === tenantId && a.seriesId === id && a.partyId === need.partyId);
	const selected = confirmedVisits(visitPreview(rows, action, day, today), visits);
	if (!selected) throw mockError(ctx, 'conflict', 'error.conflict');
	const notices = new MockPlanNotices(db, ctx);
	let conflicts = 0;
	for (const { row, date } of selected) {
		const before = { ...row };
		if (
			!applyDemoRule(
				db,
				bookings,
				row,
				date,
				action.kind === 'edit' ? action : undefined,
				action.kind === 'assign' ? action : undefined,
			)
		)
			conflicts++;
		notices.visitChanged(before, row);
	}
	need.visitRules = updateRules(need.visitRules, action, newId());
	need.revision++;
	need.updatedAt = new Date().toISOString();
	appendAudit(db, {
		tenantId,
		actorId,
		action: 'spitex.rule.' + action.kind,
		target: { kind: 'plan', id, label: need.title },
	});
	return { changed: selected.length - conflicts, conflicts };
}
