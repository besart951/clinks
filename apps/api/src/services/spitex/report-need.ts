import { type Tx } from '@clinks/db/scope';
import type { AppointmentId, PartyId, TenantId } from '@clinks/domain/ids';
import { spitexServices } from '@clinks/domain/appointments';
import { missingVisitReports } from '@clinks/domain/missing-services';
import { startOfMonth } from '@clinks/domain/dates';
import { calendarDateIn } from '@clinks/domain/zoned-day';
import { roleGrants } from '@clinks/domain/permissions';
import { pickLocale, translate } from '../../i18n.ts';
import { activeRole } from '../permissions.ts';

const dayMs = 24 * 60 * 60_000;
export type Job = { tenantId: string; appointmentId: string };
type Reminder = { recipient: string; title: string; dueDate: string };

export async function recipient(tx: Tx, tenantId: string, userId: string) {
	const role = await activeRole(tx, tenantId, userId);
	if (
		!roleGrants(role, 'planner.read') ||
		!roleGrants(role, 'spitex.read') ||
		!roleGrants(role, 'spitex.write') ||
		!roleGrants(role, 'calendar.read')
	)
		return null;
	return tx
		.selectFrom('memberships')
		.innerJoin('users', 'users.id', 'memberships.userId')
		.select(['users.id', 'users.locale'])
		.where('memberships.tenantId', '=', tenantId)
		.where('memberships.userId', '=', userId)
		.where('memberships.platformAccess', '=', false)
		.where('memberships.status', '=', 'active')
		.executeTakeFirst();
}

/** #670 is the sole definition of a missing report. Read the one visit and only
 * its own notes or unlinked notes from its local day, never an entire patient file. */
export async function reportNeed(tx: Tx, { tenantId, appointmentId }: Job, now: Date): Promise<Reminder | Date | null> {
	const visit = await tx
		.selectFrom('appointments')
		.select(['partyId', 'assigneeId', 'startsAt', 'endsAt', 'service'])
		.where('id', '=', appointmentId)
		.where('kind', '=', 'spitex')
		.where('status', '=', 'done')
		.executeTakeFirst();
	if (!visit?.partyId || !visit.assigneeId) return null;
	const deadline = new Date(visit.endsAt.getTime() + dayMs);
	if (deadline > now) return deadline;
	const tenant = await tx
		.selectFrom('tenants')
		.select(['timeZone', 'enabledModules'])
		.where('id', '=', tenantId)
		.executeTakeFirstOrThrow();
	if (!tenant.enabledModules.includes('spitex') || !tenant.enabledModules.includes('planner')) return null;
	const user = await recipient(tx, tenantId, visit.assigneeId);
	if (!user) return null;
	const partyId = visit.partyId as PartyId;
	const start = visit.startsAt.toISOString();
	const day = calendarDateIn(start, tenant.timeZone);
	const scope = { tenantId: tenantId as TenantId, month: startOfMonth(day), timeZone: tenant.timeZone };
	const notes = await tx
		.selectFrom('spitex_notes')
		.select(['appointmentId', 'date', 'assessment', 'plan', 'subjective', 'objective'])
		.where('partyId', '=', partyId)
		.where('kind', '=', 'spitex')
		.where((eb) =>
			eb.or([eb('appointmentId', '=', appointmentId), eb.and([eb('appointmentId', 'is', null), eb('date', '=', day)])]),
		)
		.execute();
	const [gap] = missingVisitReports(
		scope,
		[
			{
				id: appointmentId as AppointmentId,
				tenantId: scope.tenantId,
				kind: 'spitex',
				status: 'done',
				start,
				partyId,
				service: spitexServices.find((value) => value === visit.service) ?? null,
			},
		],
		notes.map((row) => ({
			...row,
			appointmentId: row.appointmentId as AppointmentId | null,
			tenantId: scope.tenantId,
			partyId,
			kind: 'spitex',
		})),
	);
	if (!gap || gap.unclear) return null;
	return {
		recipient: user.id,
		title: translate(pickLocale(user.locale), 'ui.ws.planner.report_task'),
		dueDate: calendarDateIn(deadline.toISOString(), tenant.timeZone),
	};
}
