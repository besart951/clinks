import { projectDutyWeek, type DutyMember } from '@clinks/domain/spitex-duty-week';
import { shiftDate } from '@clinks/domain/swiss-holidays';
import type { TableReader } from '../../data/database.ts';
import type { TenantId } from '@clinks/domain/ids';
import { capacityStaff } from './planning-team.ts';

export function demoWeek(
	db: TableReader,
	tenantId: TenantId,
	weekStart: string,
	members: readonly DutyMember[] = capacityStaff(db, tenantId),
) {
	const tenant = db.table('tenants').find((t) => t.id === tenantId)!;
	const end = shiftDate(weekStart, 6);
	const belongs = (r: { tenantId: string }) => r.tenantId === tenantId;
	const people = projectDutyWeek(weekStart, members, {
		windows: db.table('workWindows').filter((w) => belongs(w) && w.weekStart === weekStart),
		targets: db.table('targetTimes').filter(belongs),
		accounts: db
			.table('workAccounts')
			.filter((a) => belongs(a) && a.year >= Number(weekStart.slice(0, 4)) && a.year <= Number(end.slice(0, 4))),
		vacations: db
			.table('vacationRequests')
			.filter((v) => belongs(v) && v.status === 'approved' && v.startsOn <= end && v.endsOn >= weekStart),
		days: db.table('workDays').filter((d) => belongs(d) && d.date >= weekStart && d.date <= end),
	});
	return { people, timeZone: tenant.timeZone, weekStart };
}
