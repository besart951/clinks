import { visitRuleChange, type VisitRuleChange } from '@clinks/contracts/visit-rules';
import { reviewVisitRule, updateRules, proposedVisit, type DayEdit, type Assignment } from '@clinks/domain/visit-rules';
import { calendarDatesIn } from '@clinks/domain/zoned-day';
import { newId, type UserId } from '@clinks/domain/ids';
import type { Appointment } from '@clinks/domain/appointments';
import type { TableReader } from '../../data/database.ts';
import { appendAudit, type RequestContext } from '../../data/repository.ts';
import { mockError } from '../repository.ts';
import { MockPlanNotices } from './plan-notices.ts';
import { eligibleTeam } from './planning-team.ts';
import { planningCaller } from './planning-access.ts';
import { available as staffAvailable } from './staff-availability.ts';
import type { DemoBookingStore } from '../booking/state.ts';

export function applyDemoRule(
	db: TableReader,
	bookings: DemoBookingStore | undefined,
	visit: Appointment,
	date: string,
	edit?: DayEdit,
	assignment?: Assignment,
) {
	const { tenantId } = visit;
	const team = eligibleTeam(db, tenantId);
	const zone = db.table('tenants').find((t) => t.id === tenantId)!.timeZone;
	const proposal = proposedVisit(visit, date, zone, edit, assignment);
	let available: UserId | null = null;
	if (proposal.wanted) {
		const choices = staffAvailable(
			db,
			bookings,
			{
				revision: visit.revision,
				status: visit.status,
				assigneeId: null,
				reserveState: null,
				sourceLabel: null,
				candidates: [],
				eligibleUserIds: team,
			},
			{ tenantId, timeZone: zone, start: proposal.start, end: proposal.end, excludeId: visit.id },
		);
		const candidate = team.find((id) => id === proposal.wanted);
		if (candidate && choices.some((p) => p.userId === candidate)) available = candidate;
	}
	const resolved = proposal.resolve(available);
	if (!resolved) return false;
	const { times, ...change } = resolved;
	Object.assign(visit, times, change, { updatedAt: new Date().toISOString() });
	return !resolved.visitOrigin.conflict;
}

export function demoSaveRule(
	db: TableReader,
	ctx: RequestContext,
	bookings: DemoBookingStore,
	id: string,
	input: VisitRuleChange,
) {
	const { tenantId, actorId } = planningCaller(ctx, 'visits');
	const parsed = visitRuleChange.safeParse(input);
	if (!parsed.success) throw mockError(ctx, 'validation', 'error.validation');
	const { action } = parsed.data;
	const need = db.table('visitNeeds').find((n) => n.tenantId === tenantId && n.id === id);
	if (!need || need.retired) throw mockError(ctx, 'not_found', 'error.ws.not_found');
	const day = calendarDatesIn(db.table('tenants').find((t) => t.id === tenantId)!.timeZone);
	const today = day(new Date().toISOString());
	const rows = db
		.table('appointments')
		.filter((a) => a.kind === 'spitex' && a.tenantId === tenantId && a.seriesId === id && a.partyId === need.partyId);
	const result = reviewVisitRule(need, parsed.data, rows, day, today);
	if ('error' in result) {
		if (result.error === 'past') throw mockError(ctx, 'validation', 'error.validation');
		throw mockError(ctx, 'conflict', 'error.conflict');
	}
	if (action.kind === 'assign' && !eligibleTeam(db, tenantId).some((uid) => uid === action.userId))
		throw mockError(ctx, 'forbidden', 'error.forbidden');
	const { selected } = result;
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
