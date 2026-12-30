import type { Tx } from '@clinks/db/scope';
import { startOfWeek } from '@clinks/domain/dates';
import { shiftDate } from '@clinks/domain/swiss-holidays';
import { tourDay } from '@clinks/domain/tour-slots';
import { zonedDays } from '@clinks/domain/zoned-day';
import type { AccessClaims } from '../../tokens.ts';
import { activeReservations, overlappingAppointments } from '../appointments/occupied.ts';
import type { Services } from '../context.ts';
import { type MemberScope } from '../permissions.ts';
import { projectWeek } from './duty-week.ts';
import { withPlanAccess } from './planning-access.ts';
import { capacityStaff, eligibleTeam } from './planning-team.ts';
export async function slots(tx: Tx, scope: MemberScope, timeZone: string, date: string, now: Date, only?: string) {
	const { tenantId } = scope;
	const staff = await capacityStaff(
		tx,
		scope,
		(await eligibleTeam(tx, tenantId)).filter((id) => !only || only === id),
	);
	const plans = [];
	for (const weekStart of new Set([startOfWeek(date), startOfWeek(shiftDate(date, 1))])) {
		plans.push({ weekStart, timeZone, people: await projectWeek(tx, scope, weekStart, staff) });
	}
	const local = zonedDays(timeZone);
	const first = new Date(local(date).boundary(0, false)),
		last = new Date(local(shiftDate(date, 2)).boundary(0, false));

	const interval = { startsAt: first, endsAt: last };
	const booked = await overlappingAppointments(tx, tenantId, interval)
		.select(['startsAt', 'endsAt', 'status', 'assigneeId'])
		.where('assigneeId', 'is not', null)
		.execute();
	const held = await activeReservations(tx, tenantId, interval, now)
		.select(['effectiveStart', 'effectiveEnd', 'assigneeId'])
		.execute();
	return tourDay(date, plans, [
		...booked.map((r) => ({
			status: r.status,
			assigneeId: r.assigneeId,
			start: r.startsAt.toISOString(),
			end: r.endsAt.toISOString(),
		})),
		...held.map((r) => ({
			assigneeId: r.assigneeId,
			start: r.effectiveStart.toISOString(),
			end: r.effectiveEnd.toISOString(),
			status: 'planned',
		})),
	]);
}
export function tourSlots(services: Pick<Services, 'db' | 'now'>, claims: AccessClaims, date: string) {
	return withPlanAccess(services, claims, 'tour', (tx, scope, zone) => slots(tx, scope, zone, date, services.now()));
}
