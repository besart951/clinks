import { activeReservations, overlappingAppointments } from '../appointments/occupied.ts';
import type { BookingSettingsView } from '@clinks/contracts/booking';
import { type Tx } from '@clinks/db/scope';
import type { AvailabilityInput } from '@clinks/domain/booking';
import { bookingAssignees } from '@clinks/domain/booking-catalog';
import { vacationBusy } from '@clinks/domain/vacations';
import { missing } from './booking-errors.ts';
import { therapists } from './catalog.ts';

export async function vacationSlots(tx: Tx, floor: Date, horizon: Date) {
	const rows = await tx
		.selectFrom('vacation_requests')
		.select(['userId', 'startsOn', 'endsOn', 'startsPm', 'endsAm', 'status'])
		.where('status', '=', 'approved')
		.where('endsOn', '>=', floor.toISOString().slice(0, 10))
		.where('startsOn', '<=', horizon.toISOString().slice(0, 10))
		.execute();
	return vacationBusy(rows);
}
export async function availability(
	tx: Tx,
	config: BookingSettingsView,
	typeId: string,
	now: Date,
	exclude?: string,
): Promise<AvailabilityInput> {
	const type = await tx
		.selectFrom('bookingTypes')
		.selectAll()
		.where('id', '=', typeId)
		.where('onlineBookable', '=', true)
		.where('archived', '=', false)
		.executeTakeFirst();
	if (!type) throw missing();

	const horizon = new Date(now.valueOf() + (config.maxHorizonDays + 2) * 86400000),
		floor = new Date(now.valueOf() - 86400000);
	const period = { startsAt: floor, endsAt: horizon };
	const [staff, assigned, rules, changes, appointments, reservations] = await Promise.all([
		therapists(tx),
		tx.selectFrom('bookingTypeAssignees').select('userId').where('bookingTypeId', '=', typeId).execute(),
		tx.selectFrom('availabilityRules').selectAll().where('bookableOnline', '=', true).execute(),
		tx
			.selectFrom('availabilityOverrides')
			.selectAll()
			.where('endsOn', '>=', floor.toISOString().slice(0, 10))
			.where('startsOn', '<=', horizon.toISOString().slice(0, 10))
			.execute(),

		overlappingAppointments(tx, type.tenantId, period).select(['id', 'assigneeId', 'startsAt', 'endsAt']).execute(),
		activeReservations(tx, type.tenantId, period, now)
			.select(['assigneeId', 'effectiveStart', 'effectiveEnd', 'appointmentId'])
			.execute(),
	]);
	return {
		now: now.toISOString(),
		settings: config,
		type,
		assigneeIds: bookingAssignees(
			staff,
			assigned.map((a) => a.userId),
		),
		rules,
		overrides: changes,
		busy: [
			...(await vacationSlots(tx, floor, horizon)),
			...appointments
				.filter((a) => a.id !== exclude)
				.map((a) => ({ assigneeId: a.assigneeId, startsAt: a.startsAt.toISOString(), endsAt: a.endsAt.toISOString() })),
			...reservations
				.filter((r) => r.appointmentId !== exclude)
				.map((r) => ({
					assigneeId: r.assigneeId,
					startsAt: r.effectiveStart.toISOString(),
					endsAt: r.effectiveEnd.toISOString(),
				})),
		],
	};
}
