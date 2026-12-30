import { type Tx } from '@clinks/db/scope';
import type { CapacityPlan } from '@clinks/domain/spitex-capacity';
import { suggestStaff, visitPeriod, visitWeeks } from '@clinks/domain/spitex-suggestions';
import { activeReservations, overlappingAppointments } from '../appointments/occupied.ts';
import type { PlanningScope } from '../permissions.ts';
import { projectWeek } from './duty-week.ts';
import { capacityStaff } from './planning-team.ts';
import type { ReserveSnapshot } from '@clinks/domain/spitex-reserve';

export async function available(
	tx: Tx,
	scope: PlanningScope,
	timeZone: string,
	current: ReserveSnapshot & { startsAt: Date; endsAt: Date },
	ids: string[],
	now: Date,
	excludeId?: string,
) {
	const { tenantId } = scope;
	const { startsAt, endsAt } = current;
	const period = visitPeriod(startsAt.toISOString(), endsAt.toISOString(), timeZone);
	// Active holds and online appointment buffers can rule out a slot. Do not reveal
	// details about them or count a reservation a second time in the planned load.

	if (!ids.length) return [];
	const taken = await activeReservations(tx, tenantId, current, now)
		.select('assigneeId')
		.where('assigneeId', 'in', ids)
		.execute();
	const blocked = new Set(taken.map((r) => r.assigneeId));
	const staff = await capacityStaff(
		tx,
		scope,
		ids.filter((id) => !blocked.has(id)),
	);
	if (!staff.length) return [];
	const weeks: CapacityPlan[] = [];
	for (const weekStart of visitWeeks(period)) {
		const people = await projectWeek(tx, scope, weekStart, staff);
		if (!people.some((p) => p.windows.length)) return [];
		weeks.push({ weekStart, timeZone, people });
	}

	let occupied = overlappingAppointments(tx, tenantId, { startsAt: new Date(period.from), endsAt: new Date(period.to) })
		.select(['assigneeId', 'startsAt', 'endsAt', 'status'])
		.where(
			'assigneeId',
			'in',
			staff.map((p) => p.userId),
		);
	if (excludeId) occupied = occupied.where('id', '!=', excludeId);
	const rows = await occupied.execute();
	return suggestStaff(
		current,
		period,
		weeks,
		rows.map((row) => ({
			assigneeId: row.assigneeId,
			start: row.startsAt.toISOString(),
			end: row.endsAt.toISOString(),
			status: row.status,
		})),
	);
}
