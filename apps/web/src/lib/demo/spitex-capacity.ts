import { saveWindowsInput, type WindowChange } from '@clinks/contracts/spitex-capacity';
import { capacityAccess, byWindow, dutyDays, type CapacityPlan } from '@clinks/domain/spitex-capacity';
import { newId } from '@clinks/domain/ids';
import type { WorkspaceCache } from '../data/database.ts';
import { appendAudit, type RequestContext } from '../data/repository.ts';
import type { CapacityRepository } from '../data/spitex-capacity.ts';
import { allowedCaller, mockError } from './repository.ts';
import { eligibleTeam } from './spitex-reserve.ts';

export function demoCapacity(db: WorkspaceCache, ctx: RequestContext): CapacityRepository {
	function load(weekStart: string, change?: WindowChange): Promise<CapacityPlan> {
		return db.request(
			() => {
				const { tenantId, actorId } = allowedCaller(ctx, 'spitex.read');
				const access = capacityAccess((p) => ctx.can(p));
				const tenant = db.table('tenants').find((t) => t.id === tenantId);
				if (!tenant || !ctx.booked('spitex') || !access.read || (change && !access.write))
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
					const match = (row: { tenantId: string; userId: string }) =>
						row.tenantId === tenantId && row.userId === userId;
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
			},
			change ? ['workWindows', 'audit'] : [],
		);
	}
	return { get: (week) => load(week), save: (change) => load(change.weekStart, change) };
}
