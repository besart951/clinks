import { affectsClosedVisits } from '@clinks/domain/closed-care';
import {
	type CareOrder,
	monthSummary,
	needsReason,
	type CareMonth,
	type VisitService,
} from '@clinks/domain/care-services';
import { startOfMonth } from '@clinks/domain/dates';
import type { AppointmentId } from '@clinks/domain/ids';
import { calendarDateIn } from '@clinks/domain/zoned-day';
import { isReleased, visitWeek } from '@clinks/domain/spitex-release';
import type { Appointment } from '@clinks/domain/appointments';
import type { CalendarDate } from '@clinks/domain/records';
import { ApiError } from '../../data/api-error.ts';
import type { TableReader } from '../../data/database.ts';
import type { RequestContext } from '../../data/repository.ts';
import type { DemoRules } from '../rules.ts';

/**
 * The demo's stand-in for the API's care guard (apps/api care-services.ts) and the RLS policies of 0070: staff
 * record services on their own released visits, planners close a month, and a closed month takes no more changes.
 */
/** Who may see a client's care data in the demo, as the RLS policies `plans_spitex` and `visits_client` decide. */
export function careAccess(db: TableReader, context: RequestContext) {
	const timeZone = () => db.table('tenants').find((row) => row.id === context.tenantId())?.timeZone ?? 'Europe/Zurich';
	const released = (visit: Appointment) =>
		isReleased(
			db.table('weekReleases').filter((row) => row.tenantId === visit.tenantId),
			visitWeek(visit.start, timeZone()),
		);
	return {
		timeZone,
		released,
		plans: () => context.can('spitex.read'),
		visitsClient: (partyId: string) =>
			db
				.table('appointments')
				.some(
					(row) =>
						row.tenantId === context.tenantId() &&
						row.kind === 'spitex' &&
						row.partyId === partyId &&
						row.assigneeId === context.actorId() &&
						released(row),
				),
		visit: (appointmentId: string | null) =>
			db.table('appointments').find((row) => row.id === appointmentId && row.tenantId === context.tenantId()),
	};
}

export function careRules(db: TableReader, context: RequestContext) {
	const { timeZone, plans, released, visitsClient, visit } = careAccess(db, context);
	const visitMonth = (visit: Appointment) => startOfMonth(calendarDateIn(visit.start, timeZone()));
	const closed = (partyId: string, month: CalendarDate) =>
		db
			.table('careMonths')
			.some((row) => row.tenantId === context.tenantId() && row.partyId === partyId && row.month === month);
	const fail = (
		code: 'validation' | 'conflict' | 'forbidden',
		key: Parameters<RequestContext['localize']>[0],
		fields = {},
	) => new ApiError(code, context.localize(key), fields, key);
	const visitOf = (service: Pick<VisitService, 'appointmentId'>) => visit(service.appointmentId);
	const lockedBy = (service: VisitService) => {
		const visit = visitOf(service);
		return visit && closed(service.partyId, visitMonth(visit)) ? fail('conflict', 'error.ws.care.month_closed') : null;
	};
	const partyName = (partyId: string) => db.table('parties').find((row) => row.id === partyId)?.displayName ?? '';

	const visitServices: DemoRules<'visit_services'> = {
		visible: (row) => plans() || row.userId === context.actorId(),
		allows: (row) => {
			if (context.can('spitex.write')) return true;
			const visit = visitOf(row);
			return row.userId === context.actorId() && !!visit && visit.assigneeId === context.actorId() && released(visit);
		},
		check: (before, after) => {
			const visit = visitOf(after);
			if (!visit || visit.kind !== 'spitex' || visit.partyId !== after.partyId)
				throw new ApiError('validation', context.localize('error.validation'), {
					appointmentId: context.localize('error.validation'),
				});
			const locked = (before && lockedBy(before)) || lockedBy(after);
			if (locked) throw locked;
		},
		keeps: lockedBy,
	};
	function lockedOrder(current: CareOrder, after: CareOrder | null) {
		const own = (row: { tenantId: string; partyId: string }) =>
			row.tenantId === context.tenantId() && row.partyId === current.partyId;
		const days = new Set<CalendarDate>();
		for (const service of db.table('visitServices').filter(own)) {
			const appointment = visitOf(service);
			if (appointment && closed(current.partyId, visitMonth(appointment)))
				days.add(calendarDateIn(appointment.start, timeZone()));
		}
		if (!days.size) return null;
		const orders = db.table('careOrders').filter(own);
		return affectsClosedVisits(orders, current.partyId, days, { id: current.id, after })
			? fail('conflict', 'error.ws.care.month_closed')
			: null;
	}
	const careOrders: DemoRules<'care_orders'> = {
		check: (before, after) => {
			const changed = before && before.partyId !== after.partyId;
			const locked = (changed && lockedOrder(before, after)) || lockedOrder(after, after);
			if (locked) throw locked;
		},
		keeps: (before) => lockedOrder(before, null),
		visible: (row) => plans() || visitsClient(row.partyId),
		label: (row) => partyName(row.partyId),
	};
	const careMonths: DemoRules<'care_months'> = {
		visible: (row) => plans() || visitsClient(row.partyId),
		label: (row) => `${partyName(row.partyId)} ${row.month.slice(0, 7)}`,
		check: (before, after) => {
			if (before) throw fail('forbidden', 'error.forbidden');
			if (after.reason.trim()) return;
			const tenant = (row: { tenantId: string }) => row.tenantId === after.tenantId;
			const services = db.table('visitServices').filter((row) => tenant(row) && row.partyId === after.partyId);
			const dates = new Map<AppointmentId, CalendarDate>();
			for (const service of services) {
				const visit = visitOf(service);
				if (visit) dates.set(visit.id, calendarDateIn(visit.start, timeZone()));
			}
			const orders = db.table('careOrders').filter((row) => tenant(row) && row.partyId === after.partyId);
			const [summary] = monthSummary(orders, services, dates, after.month);
			if (summary && needsReason(summary))
				throw fail('validation', 'error.ws.care.reason_required', {
					reason: context.localize('error.ws.care.reason_required'),
				});
		},
		after: (_before, after) => stampRelease(db, after, context),
	};
	return { visit_services: visitServices, care_orders: careOrders, care_months: careMonths };
}

/** The server sets who closed the month and when. */
function stampRelease(db: TableReader, month: CareMonth | null, context: RequestContext) {
	const row = month && db.table('careMonths').find((candidate) => candidate.id === month.id);
	if (!row || row.releasedBy) return;
	row.releasedBy = context.actorId();
	row.releasedAt = new Date().toISOString();
}
