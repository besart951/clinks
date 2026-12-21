import { demoTour } from './tour.ts';
import type { DemoBookingStore } from './booking-state.ts';
import {
	assignSuggestionInput,
	type AssignSuggestion,
	type SuggestionList,
} from '@clinks/contracts/spitex-suggestions';
import { matchesSuggestion, suggestStaff, visitPeriod, visitWeeks } from '@clinks/domain/spitex-suggestions';
import { saveWindowsInput, type WindowChange } from '@clinks/contracts/spitex-capacity';
import { capacityAccess, byWindow, dutyDays, type CapacityPlan } from '@clinks/domain/spitex-capacity';
import { newId } from '@clinks/domain/ids';
import type { WorkspaceCache } from '../data/database.ts';
import { appendAudit, type RequestContext } from '../data/repository.ts';
import type { CapacityRepository } from '../data/spitex-capacity.ts';
import { allowedCaller, mockError } from './repository.ts';
import { eligibleTeam, reserveRecord, reserveTables } from './spitex-reserve.ts';

export function demoCapacity(db: WorkspaceCache, ctx: RequestContext, bookings: DemoBookingStore): CapacityRepository {
	function week(weekStart: string, change?: WindowChange, project = false): CapacityPlan {
		const { tenantId, actorId } = allowedCaller(ctx, 'spitex.read');
		const access = capacityAccess((p) => ctx.can(p));
		const tenant = db.table('tenants').find((t) => t.id === tenantId);
		if (!tenant || !ctx.booked('spitex') || (!project && !access.read) || (change && !access.write))
			throw mockError(ctx, 'forbidden', 'error.forbidden');
		const facet = (userId: string) =>
			db.table('employeeFacets').find((f) => f.tenantId === tenantId && f.userId === userId);
		const team = eligibleTeam(db, tenantId).filter((id) => facet(id)?.active !== false);
		const shifts = db.table('workWindows');
		const entry = (userId: string) =>
			shifts.find((w) => w.tenantId === tenantId && w.userId === userId && w.weekStart === weekStart);
		if (change) {
			const parsed = saveWindowsInput.safeParse(change);
			if (!parsed.success) throw mockError(ctx, 'validation', 'error.validation');
			const userId = team.find((id) => id === change.userId);
			if (!userId) throw mockError(ctx, 'not_found', 'error.ws.not_found');
			const current = entry(userId);
			if ((current?.revision ?? 0) !== change.revision) throw mockError(ctx, 'conflict', 'error.conflict');
			const windows = parsed.data.windows.sort(byWindow);
			const id = current?.id ?? newId<string>();
			if (current) {
				current.revision++;
				current.windows = windows;
			} else shifts.push({ id, tenantId, userId, weekStart, windows, revision: 1 });
			appendAudit(db, {
				tenantId,
				actorId,
				action: 'spitex.windows.updated',
				target: { kind: 'plan', id, label: weekStart },
			});
		}
		const people = team.map((userId) => {
			const match = (row: { tenantId: string; userId: string }) => row.tenantId === tenantId && row.userId === userId;
			const stored = entry(userId);
			const days = dutyDays(weekStart, {
				targets: db.table('targetTimes').filter(match),
				fallback: facet(userId)?.weeklyTargetMinutes ?? null,
				accounts: db.table('workAccounts').filter(match),
				days: db.table('workDays').filter(match),
			});
			return { userId, revision: stored?.revision ?? 0, windows: stored?.windows ?? [], days };
		});
		return { people, timeZone: tenant.timeZone, weekStart };
	}
	function suggestions(id: string) {
		const { tenantId } = allowedCaller(ctx, 'spitex.read');
		const tenant = db.table('tenants').find((t) => t.id === tenantId);
		if (!tenant || !ctx.booked('spitex') || !capacityAccess((p) => ctx.can(p)).write)
			throw mockError(ctx, 'forbidden', 'error.forbidden');
		const { visit, current, decide } = reserveRecord(db, ctx, id);
		if (visit.assigneeId || visit.status === 'done' || visit.status === 'cancelled')
			throw mockError(ctx, 'conflict', 'error.ws.suggestion_changed');
		const period = visitPeriod(visit.start, visit.end, tenant.timeZone);
		const plans: CapacityPlan[] = [];
		for (const start of visitWeeks(period)) {
			const plan = week(start);
			plans.push(plan);
			if (!plan.people.some((p) => p.windows.length)) break;
		}
		const visits = db.table('appointments').filter((a) => a.tenantId === tenantId);
		const reserved = bookings.reservedDuring(tenantId, period, visits);
		const list: SuggestionList = {
			timeZone: tenant.timeZone,
			reserve: current.candidates.length > 0,
			revision: visit.revision,
			people: suggestStaff(current, period, plans, visits).filter((p) => !reserved.has(p.userId)),
		};
		return { list, decide };
	}
	function assign(id: string, selection: AssignSuggestion) {
		if (!assignSuggestionInput.safeParse(selection).success) throw mockError(ctx, 'validation', 'error.validation');
		const { list, decide } = suggestions(id);
		if (list.revision !== selection.revision || !matchesSuggestion(list.people, selection))
			throw mockError(ctx, 'conflict', 'error.ws.suggestion_changed');
		const { revision } = decide({ action: 'claim', revision: list.revision, userId: selection.userId });
		return { revision };
	}
	return {
		...demoTour(db, ctx, bookings, (start) => week(start, undefined, true)),
		get: (start) => db.request(() => week(start)),
		save: (change) => db.request(() => week(change.weekStart, change), ['workWindows', 'audit']),
		suggestions: (id) => db.request(() => suggestions(id).list),
		assign: (id, selection) => db.request(() => assign(id, selection), reserveTables),
	};
}
