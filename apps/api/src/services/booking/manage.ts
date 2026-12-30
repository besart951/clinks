import type { BookingSettingsView } from '@clinks/contracts/booking';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import { type Tx } from '@clinks/db/scope';
import { availableSlot, reviewBookingChange, type BookingChange } from '@clinks/domain/booking-reservations';
import { ApiError } from '../../errors.ts';
import { audit } from '../audit.ts';
import type { Caller, WithConfig, WithSecrets } from '../context.ts';
import { reserveStaff } from '../staff-lock.ts';
import { availability } from './availability.ts';
import { conflict, missing } from './booking-errors.ts';
import { extendManagementLink, withLink, type LinkAccess } from './management-links.ts';
import { recipient, sendOutcome } from './messages.ts';
import { visitSummary, type Visit } from './outcome.ts';
import { bookingConflict, releaseExpired } from './reservations.ts';
type Dependencies = LinkAccess & WithConfig<'MAIL_FROM' | 'WEB_ORIGIN'> & WithSecrets<'seal'>;

export function manage(services: LinkAccess, token: string, caller: Caller) {
	return withLink(services, token, caller, async ({ visits, config, practiceName, now }) => {
		const typeId = visits[0].bookingTypeId;
		if (!typeId) throw missing();
		return {
			appointments: visits.map((v) => visitSummary(v, config.cancellationCutoffHours, now)),
			practiceName,
			phone: config.publicPhone,
			slugOrToken: config.slug ?? config.publicToken,
			typeId,
		};
	});
}

type Slot = Extract<BookingChange, { kind: 'reschedule' }>['slot'];

async function updateVisit(tx: Tx, config: BookingSettingsView, visit: Visit, now: Date, slot?: Slot) {
	let values: Partial<Pick<Visit, 'status' | 'assigneeId' | 'startsAt' | 'endsAt'>> = { status: 'cancelled' };
	if (slot) {
		if (!visit.bookingTypeId) throw missing();
		await releaseExpired(tx, now);
		const state = await availability(tx, config, visit.bookingTypeId, now, visit.id);
		const next = availableSlot(state, slot);
		if (!next) throw conflict();
		values = { startsAt: new Date(next.startsAt), endsAt: new Date(next.endsAt), assigneeId: next.assigneeId };
	}
	return tx
		.updateTable('appointments')
		.set({ ...values, revision: visit.revision + 1, updatedAt: now, remindedAt: null })
		.where('id', '=', visit.id)
		.returningAll()
		.executeTakeFirstOrThrow();
}

async function change(services: Dependencies, token: string, caller: Caller, request: BookingChange) {
	return withLink(services, token, caller, async ({ tx, tenantId, visits, config, linkId, now }) => {
		const decision = reviewBookingChange(
			visits.map((v) => ({
				appointmentId: v.id,
				assigneeId: v.assigneeId,
				startsAt: v.startsAt.toISOString(),
				status: v.status,
			})),
			request,
			config.cancellationCutoffHours,
			+now,
		);
		if ('error' in decision) throw decision.error === 'missing' ? missing() : new ApiError(409, 'error.booking.cutoff');
		const rows = visits.filter((v) => decision.appointmentIds.has(v.id));
		if (!rows.length) return;
		const slot = request.kind === 'reschedule' ? request.slot : undefined;
		if (slot && !config.enabled) throw missing();

		const staff = rows.flatMap((v) => (v.assigneeId ? [v.assigneeId] : []));
		if (slot) staff.push(slot.assigneeId);
		await reserveStaff(tx, tenantId, staff);
		const changed: Visit[] = [];
		for (const visit of rows) changed.push(await updateVisit(tx, config, visit, now, slot));
		if (slot) await extendManagementLink(tx, linkId, changed, now);
		await sendOutcome(tx, services, {
			tenantId,
			visits: changed,
			event: slot ? 'rescheduled' : 'cancelled',
			email: await recipient(tx, changed[0].id),
			link: webLink(services.config.WEB_ORIGIN, publicRoutes.bookingManage(token)),
		});
		await audit(
			tx,
			{
				tenantId,
				actorId: null,
				action: slot ? 'booking.rescheduled' : 'booking.cancelled',
				target: changed[0].id,
			},
			caller,
		);
	}).catch(bookingConflict);
}

export const cancel = (services: Dependencies, token: string, caller: Caller, appointmentId?: string) =>
	change(services, token, caller, { kind: 'cancel', appointmentId });
export const reschedule = (services: Dependencies, token: string, caller: Caller, appointmentId: string, slot: Slot) =>
	change(services, token, caller, { kind: 'reschedule', appointmentId, slot });
