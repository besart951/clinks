import { asTenantSystem, type Tx } from '@clinks/db/scope';
import { shiftDate } from '@clinks/domain/swiss-holidays';
import { type PlanningScope } from '../permissions.ts';
import { projectDutyWeek, type DutyMember } from '@clinks/domain/spitex-duty-week';
/** Just the projected week for active, assignable members. Never expose a leave reason or actual hours. */
export async function projectWeek(tx: Tx, scope: PlanningScope, weekStart: string, members: readonly DutyMember[]) {
	if (!members.length) return [];
	const end = shiftDate(weekStart, 6);
	const { tenantId } = scope;
	const ids = members.map((m) => m.userId);
	const windows = await tx
		.selectFrom('spitexWorkWindows')
		.select(['userId', 'revision', 'windows'])
		.where('tenantId', '=', tenantId)
		.where('weekStart', '=', weekStart)
		.where('userId', 'in', ids)
		.execute();
	return asTenantSystem(tx, scope, async (tx) => {
		const vacations = await tx
			.selectFrom('vacation_requests')
			.select(['userId', 'startsOn', 'endsOn', 'startsPm', 'endsAm'])
			.where('tenantId', '=', tenantId)
			.where('userId', 'in', ids)
			.where('status', '=', 'approved')
			.where('startsOn', '<=', end)
			.where('endsOn', '>=', weekStart)
			.execute();
		const days = await tx
			.selectFrom('work_time_days')
			.select(['userId', 'date', 'kind', 'half'])
			.where('tenantId', '=', tenantId)
			.where('userId', 'in', ids)
			.where('date', '>=', weekStart)
			.where('date', '<=', end)
			.execute();
		const accounts = await tx
			.selectFrom('work_time_accounts')
			.select(['userId', 'year', 'canton'])
			.where('tenantId', '=', tenantId)
			.where('userId', 'in', ids)
			.where('year', 'in', [Number(weekStart.slice(0, 4)), Number(end.slice(0, 4))])
			.execute();
		const targets = await tx
			.selectFrom('employee_target_times')
			.select(['userId', 'validFrom', 'weeklyTargetMinutes'])
			.where('tenantId', '=', tenantId)
			.where('userId', 'in', ids)
			.execute();
		return projectDutyWeek(weekStart, members, { windows, vacations, days, accounts, targets });
	});
}
