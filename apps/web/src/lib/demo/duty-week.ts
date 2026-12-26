import type { WorkspaceCache } from '../data/database.ts';
import type { TenantId } from '@clinks/domain/ids';
import { dutyDays } from '@clinks/domain/spitex-capacity';
import { eligibleTeam } from './spitex-reserve.ts';
export function demoWeek(db: WorkspaceCache, tenantId: TenantId, weekStart: string) {
	const tenant = db.table('tenants').find((t) => t.id === tenantId)!;
	const facet = (userId: string) =>
		db.table('employeeFacets').find((f) => f.tenantId === tenantId && f.userId === userId);
	const team = eligibleTeam(db, tenantId).filter((id) => facet(id)?.active !== false);
	const shifts = db.table('workWindows');
	const entry = (userId: string) =>
		shifts.find((w) => w.tenantId === tenantId && w.userId === userId && w.weekStart === weekStart);
	const people = team.map((userId) => {
		const match = (row: { tenantId: string; userId: string }) => row.tenantId === tenantId && row.userId === userId;
		const stored = entry(userId);
		const days = dutyDays(weekStart, {
			targets: db.table('targetTimes').filter(match),
			fallback: facet(userId)?.weeklyTargetMinutes ?? null,
			accounts: db.table('workAccounts').filter(match),
			vacations: db.table('vacationRequests').filter((r) => match(r) && r.status === 'approved'),
			days: db.table('workDays').filter(match),
		});
		return { userId, revision: stored?.revision ?? 0, windows: stored?.windows ?? [], days };
	});
	return { people, timeZone: tenant.timeZone, weekStart };
}
