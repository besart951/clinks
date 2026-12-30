import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import { newId } from '@clinks/domain/ids';
import { type PublicBookingRepository } from '../../data/booking/public.ts';
import {
	bookingCodeAttempts,
	canSelfManage,
	conflictsWithAbsence,
	cutoffAt,
	reservationBounds,
} from '@clinks/domain/booking-reservations';
import type { ConfirmationActions } from './booking-actions.ts';
import type { BookingContext } from './public-state.ts';

export function confirmOperations(
	ctx: Pick<BookingContext, 'data' | 'findHold' | 'now' | 'practice' | 'reject' | 'save' | 'store'>,
	baseUrl: string,
	{ recordDemoPatient, issueBookingAgreement }: ConfirmationActions,
): Pick<PublicBookingRepository, 'confirm'> {
	const reject: BookingContext['reject'] = ctx.reject;
	const { practice, data, save, findHold, store, now } = ctx;
	return {
		async confirm(key, id, code) {
			const d = data();
			const { tenant, s, brand } = practice(key);
			const completed = d.bookings.find((b) => b.tenant === tenant && b.holdId === id);
			if (completed && code === '000000' && (completed.validUntil ?? 0) > now())
				return structuredClone(completed.receipt);
			const h = findHold(d, key, id);
			if (code !== '000000') {
				h.attempts++;
				if (h.attempts >= bookingCodeAttempts) h.expires = 0;
				save(d);
				reject(
					h.attempts >= bookingCodeAttempts ? 410 : 422,
					h.attempts >= bookingCodeAttempts ? 'ui.ws.booking.hold_expired' : 'ui.ws.booking.bad_code',
				);
			}
			const type = s.types.find((t) => t.id === h.typeId);
			if (!type) reject(404, 'error.ws.not_found');
			const held = h.slots.map((slot) => ({
				assigneeId: slot.assigneeId,
				...reservationBounds(slot, h.buffers ?? type),
			}));
			if (conflictsWithAbsence(held, store.vacations(h.tenant))) reject(409, 'error.booking.slot_unavailable');
			const token = newId<string>(),
				visits = h.slots.map((slot) => {
					const visit = {
						appointmentId: newId<string>(),
						...slot,
						status: s.settings.approvalMode === 'manual' ? 'planned' : 'confirmed',
						cutoffAt: cutoffAt(slot.startsAt, s.settings.cancellationCutoffHours),
					};
					return { ...visit, canSelfManage: canSelfManage(visit, now()) };
				});
			const patient = await recordDemoPatient(h.tenant, h.patient, visits, type);
			let contractSignUrl: string | null = null;
			if (s.settings.defaultContractTemplateId && s.settings.approvalMode === 'instant') {
				contractSignUrl = await issueBookingAgreement({
					cancellationHours: s.settings.cancellationCutoffHours,
					tenantId: h.tenant,
					templateId: s.settings.defaultContractTemplateId,
					patientId: patient.partyId,
					patientName: h.fullName,
					requestId: h.id,
					email: h.email,
					practiceName: brand.name,
				});
			}
			if (s.settings.approvalMode === 'manual') {
				for (const v of visits)
					s.inbox.push({
						appointmentId: v.appointmentId,
						partyId: patient.partyId,
						patientName: h.fullName,
						bookingTypeName: type.name,
						startsAt: v.startsAt,
						endsAt: v.endsAt,
						seriesId: patient.seriesId,
						hasPrescription: h.patient.hasPrescription ?? null,
						payerKind: h.patient.payerKind ?? null,
						note: h.note,
						addressMismatchWarning: patient.mismatch,
					});
				store.write(h.tenant, s);
			}
			const receipt = {
				appointments: visits,
				manageUrl: webLink(baseUrl, publicRoutes.bookingManage(token)),
				contractSignUrl,
				approvalMode: s.settings.approvalMode,
			};
			d.bookings.push({
				token,
				holdId: h.id,
				validUntil: h.expires,
				email: h.email,
				tenant: h.tenant,
				typeId: h.typeId,
				visits,
				receipt,
			});
			d.holds = d.holds.filter((a) => a.id !== id);
			save(d);
			return receipt;
		},
	};
}
