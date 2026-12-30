import type { DropCommand } from '@clinks/contracts/tour';
import { findPlacement, matchesPlacement, selectable } from '@clinks/domain/tour-slots';
import { calendarDateIn } from '@clinks/domain/zoned-day';
import { visitWeek } from '@clinks/domain/spitex-release';
import { addDays, startOfWeek } from '@clinks/domain/dates';
import type { AppointmentId } from '@clinks/domain/ids';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services, WithConfig } from '../context.ts';
import { fillWeeklyPlans } from './weekly-treatments.ts';
import { reserveStaff } from '../staff-lock.ts';
import { changeWindow, recordPlanNotices } from './plan-notices.ts';
import { withPlanAccess } from './planning-access.ts';
import { conflict } from './plan-conflict.ts';
import { checkClient } from './planning-client.ts';
import { slots } from './tour-slots.ts';
type Dependencies = Pick<Services, 'db' | 'now'> & WithConfig<'WEB_ORIGIN'>;
export function assignTour(services: Dependencies, claims: AccessClaims, cmd: DropCommand, caller: Caller) {
	return withPlanAccess(services, claims, 'tour', async (tx, scope, zone) => {
		const { tenantId } = scope;
		const { visitId, userId, revision } = cmd.expected;
		const row = await tx
			.selectFrom('appointments')
			.selectAll()
			.where('id', '=', visitId)
			.where('tenantId', '=', tenantId)
			.where('kind', '=', 'spitex')
			.forUpdate()
			.executeTakeFirst();
		if (
			!row ||
			row.revision !== revision ||
			!selectable(row) ||
			calendarDateIn(row.startsAt.toISOString(), zone) !== cmd.date
		)
			throw conflict();
		if (row.partyId) await checkClient(tx, row.partyId, false);
		await reserveStaff(tx, tenantId, [userId]);
		const now = services.now();
		const day = await slots(tx, scope, zone, cmd.date, now, userId);
		const result = findPlacement(
			[
				{
					id: visitId as AppointmentId,
					start: row.startsAt.toISOString(),
					end: row.endsAt.toISOString(),
					revision,
					arrivalWindow: row.arrivalWindow,
				},
			],
			cmd.target,
			userId,
			day,
		);

		if (!matchesPlacement(result, cmd.expected)) throw conflict();
		await tx
			.updateTable('appointments')
			.set({
				assigneeId: userId,
				startsAt: result.start,
				endsAt: result.end,
				preferredTimes: row.durationOnly ? null : { start: row.startsAt.toISOString(), end: row.endsAt.toISOString() },
				revision: revision + 1,
				updatedAt: now,
			})
			.where('id', '=', visitId)
			.execute();
		if (row.published)
			await recordPlanNotices(tx, services, scope, [
				{ userId, weekStart: visitWeek(result.start, zone), event: 'changed', once: changeWindow(now) },
			]);
		await audit(
			tx,
			{ actorId: scope.userId, tenantId, target: visitId, action: 'appointment.updated', meta: { userId } },
			caller,
		);
		return result;
	});
}

export function ensureTourWeek(services: Dependencies, claims: AccessClaims, date: string) {
	return withPlanAccess(services, claims, 'tour', async (tx, scope, zone) => {
		const today = calendarDateIn(services.now().toISOString(), zone);
		const start = startOfWeek(date);
		const end = addDays(start, 6);
		if (end < today) return { created: 0 };
		return { created: await fillWeeklyPlans(tx, services, scope, zone, start < today ? today : start, end) };
	});
}
