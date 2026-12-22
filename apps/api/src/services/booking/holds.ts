import { reserveStaff } from '../staff-lock.ts';
import { randomInt } from 'node:crypto';
import { sql, type Selectable } from 'kysely';
import {
	confirmedBooking,
	holdInput,
	normalizeBookingPhone,
	sanitizedBookingNote,
	type HoldInput,
} from '@clinks/contracts/booking';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import type { Database } from '@clinks/db/schema';
import type { Tx } from '@clinks/db/scope';
import { computeDaySlots, zurichDate } from '@clinks/domain/availability';
import type { AvailabilityInput, PublicTimeSlot } from '@clinks/domain/booking';
import { uuid, hashSecret, sameBytes } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import { enforceRateLimit } from '../../rate-limit.ts';
import { ipHash } from '../newsletter-consents.ts';
import { audit } from '../audit.ts';
import type { Services, Caller } from '../context.ts';
import { issueBookingContract } from '../contracts/issue.ts';
import { issueLink } from '../one-time.ts';

import {
	vacationSlots,
	availability,
	releaseExpired,
	conflict,
	inPractice,
	missing,
	type settings,
} from './catalog.ts';
import { bookingPatient } from './patient.ts';
import { sendCode, sendOutcome, visitSummary, type Visit } from './messages.ts';

export function selectSlot(
	state: AvailabilityInput,
	selection: { assigneeId: string; startsAt: string },
): PublicTimeSlot {
	const desired = new Date(selection.startsAt).toISOString();
	const slot = computeDaySlots(state, zurichDate(desired), selection.assigneeId).slots.find(
		(s) => s.startsAt === desired,
	);
	if (!slot) throw conflict();
	return slot;
}
export function reservationBounds(slot: { startsAt: string; endsAt: string }, type: AvailabilityInput['type']) {
	return {
		effectiveStart: new Date(Date.parse(slot.startsAt) - type.bufferBeforeMinutes * 60000),
		effectiveEnd: new Date(Date.parse(slot.endsAt) + type.bufferAfterMinutes * 60000),
	};
}
export async function emailLimitLock(tx: Tx, tenantId: string, email: string) {
	await sql`select pg_advisory_xact_lock(hashtextextended(${tenantId + ':booking:' + email},0))`.execute(tx);
}
export function bookingConflict(error: unknown): never {
	if ((error as { code?: string }).code === '23P01') throw conflict();
	throw error;
}
type Settings = Awaited<ReturnType<typeof settings>>;
type Hold = Selectable<Database['auth.bookingHolds']>;
const expire = () => new ApiError(410, 'error.booking.hold_expired');
const codeFor = (services: Services, id: string, code: string) =>
	hashSecret(services.secrets.deriveToken(id + ':' + code, 'booking-code'));
const newCode = () => String(randomInt(100000, 1000000));
async function activeHold(tx: Tx, id: string, now: Date) {
	const hold = await tx.selectFrom('auth.bookingHolds').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
	if (!hold || hold.consumedAt || hold.expiresAt <= now || hold.otpAttempts >= 5) throw expire();
	return hold;
}
export async function createHold(services: Services, slug: string, caller: Caller, input: HoldInput) {
	const email = input.email.trim().toLowerCase();
	await enforceRateLimit(services.limiter, 'booking-hold-ip:' + caller.ip, 20);
	await enforceRateLimit(services.limiter, 'booking-hold-email:' + hashSecret(email).toString('hex'), 10);
	return inPractice(services, slug, caller, async (tx, tenantId, config) => {
		const now = services.now(),
			id = uuid(),
			expiresAt = new Date(now.valueOf() + 600000),
			response = { holdId: id, expiresAt: expiresAt.toISOString() };
		if (input.website) return response;
		if (config.requireBirthday && !input.birthday)
			throw new ApiError(400, 'error.validation', { birthday: 'error.validation' });
		await emailLimitLock(tx, tenantId, email);
		await reserveStaff(
			tx,
			tenantId,
			input.slots.map((s) => s.assigneeId),
		);
		await releaseExpired(tx, now);
		const state = await availability(tx, config, input.typeId, now);
		if (input.slots.length > 1 && (!state.type.allowSeries || input.slots.length > state.type.maxSeriesCount))
			throw new ApiError(400, 'error.validation');
		const quotas = await sql<{
			count: number;
		}>`select (coalesce((select sum(jsonb_array_length(slots)) from auth.booking_holds where email_normalized=${email} and consumed_at is null and expires_at>${now}),0)
    +(select count(*) from auth.booking_recipients r join appointments a on a.id=r.appointment_id where r.email=${email} and a.status in ('planned','confirmed') and a.starts_at>${now}))::int as count`.execute(
			tx,
		);
		if (quotas.rows[0].count + input.slots.length > config.maxOpenBookingsPerEmail)
			throw new ApiError(429, 'error.booking.quota');
		const slots = input.slots.map((s) => selectSlot(state, s)).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
		if (slots.some((s, i) => i > 0 && s.startsAt < slots[i - 1].endsAt)) throw conflict();
		const code = newCode(),
			payload = { ...input, email, phone: normalizeBookingPhone(input.phone), note: sanitizedBookingNote(input.note) };
		await tx
			.insertInto('auth.bookingHolds')
			.values({
				id,
				tenantId,
				bookingTypeId: input.typeId,
				emailNormalized: email,
				slots: JSON.stringify(slots),
				payloadJson: JSON.stringify(payload),
				otpHash: codeFor(services, id, code),
				ipHash: ipHash(tenantId, caller.ip),
				expiresAt,
				lastSentAt: now,
			})
			.execute();
		await tx
			.insertInto('auth.bookingSlotReservations')
			.values(
				slots.map((s) => ({
					id: uuid(),
					tenantId,
					assigneeId: s.assigneeId,
					holdId: id,
					expiresAt,
					...reservationBounds(s, state.type),
				})),
			)
			.execute();
		await sendCode(tx, services, tenantId, email, code);
		return response;
	}).catch(bookingConflict);
}
export async function resend(services: Services, slug: string, caller: Caller, id: string) {
	return inPractice(services, slug, caller, async (tx, tenantId) => {
		const now = services.now(),
			hold = await activeHold(tx, id, now);
		if (hold.otpResendCount >= 2 || now.valueOf() - hold.lastSentAt.valueOf() < 60000)
			throw new ApiError(429, 'error.booking.resend_limit');
		const code = newCode();
		await tx
			.updateTable('auth.bookingHolds')
			.set({ lastSentAt: now, otpHash: codeFor(services, id, code), otpResendCount: hold.otpResendCount + 1 })
			.where('id', '=', id)
			.execute();
		await sendCode(tx, services, tenantId, hold.emailNormalized, code);
		return { holdId: id, expiresAt: hold.expiresAt.toISOString() };
	});
}
async function complete(tx: Tx, services: Services, tenantId: string, config: Settings, hold: Hold, caller: Caller) {
	const now = services.now(),
		input = holdInput.parse(hold.payloadJson);
	await emailLimitLock(tx, tenantId, hold.emailNormalized);
	await reserveStaff(
		tx,
		tenantId,
		hold.slots.map((s) => s.assigneeId),
	);
	const { partyId, addressMismatchWarning } = await bookingPatient(tx, tenantId, input);
	const type = await tx.selectFrom('bookingTypes').selectAll().where('id', '=', hold.bookingTypeId).executeTakeFirst();
	if (!type) throw missing();
	const seriesId = hold.slots.length > 1 ? uuid() : null,
		manual = config.approvalMode === 'manual',
		visits: Visit[] = [];
	const locks = await tx
		.selectFrom('auth.bookingSlotReservations')
		.selectAll()
		.where('holdId', '=', hold.id)
		.where('releasedAt', 'is', null)
		.forUpdate()
		.execute();
	if (locks.length !== hold.slots.length) throw expire();
	// A vacation may have been approved since the hold was placed.
	const away = await vacationSlots(
		tx,
		new Date(now.valueOf() - 86400000),
		new Date(now.valueOf() + (config.maxHorizonDays + 2) * 86400000),
	);
	if (
		locks.some((r) =>
			away.some(
				(v) =>
					v.assigneeId === r.assigneeId &&
					Date.parse(v.startsAt) < r.effectiveEnd.valueOf() &&
					Date.parse(v.endsAt) > r.effectiveStart.valueOf(),
			),
		)
	)
		throw conflict();
	for (const slot of hold.slots) {
		const appointment = await tx
			.insertInto('appointments')
			.values({
				id: uuid(),
				tenantId,
				kind: 'physio',
				status: manual ? 'planned' : 'confirmed',
				title: type.name,
				partyId,
				assigneeId: slot.assigneeId,
				startsAt: slot.startsAt,
				endsAt: slot.endsAt,
				seriesId,
				service: type.service,
				bookingTypeId: type.id,
				bookingSource: 'online',
				bookingApprovalStatus: manual ? 'pending' : null,
				bookingMeta: JSON.stringify({
					hasPrescription: input.hasPrescription ?? null,
					payerKind: input.payerKind ?? null,
					note: input.note ?? '',
					addressMismatchWarning,
					sourceHoldId: hold.id,
				}),
				arrivalWindow: null,
				billedInvoiceId: null,
			})
			.returningAll()
			.executeTakeFirstOrThrow();
		visits.push(appointment);
		const reservation = locks.find(
			(l) =>
				l.assigneeId === slot.assigneeId &&
				l.effectiveStart.valueOf() <= Date.parse(slot.startsAt) &&
				l.effectiveEnd.valueOf() >= Date.parse(slot.endsAt),
		);
		if (!reservation) throw expire();
		await tx
			.updateTable('auth.bookingSlotReservations')
			.set({ holdId: null, appointmentId: appointment.id, expiresAt: null })
			.where('id', '=', reservation.id)
			.execute();
		await tx
			.insertInto('auth.bookingRecipients')
			.values({ appointmentId: appointment.id, tenantId, email: hold.emailNormalized })
			.execute();
	}
	await tx
		.updateTable('auth.bookingHolds')
		.set({ consumedAt: now, payloadJson: '{}' })
		.where('id', '=', hold.id)
		.execute();
	const first = visits[0],
		link = await issueLink(tx, {
			purpose: 'booking_manage',
			appointmentId: first.id,
			seriesId: seriesId ?? undefined,
			tenantId,
			now,
			expiresAt: new Date(Math.max(...visits.map((v) => v.endsAt.valueOf())) + 86400000),
		});
	const manageUrl = webLink(services.config.WEB_ORIGIN, publicRoutes.bookingManage(link.token));
	const contractSignUrl =
		config.defaultContractTemplateId && !manual
			? await issueBookingContract(
					tx,
					services,
					{
						tenantId,
						partyId,
						templateId: config.defaultContractTemplateId,
						requestId: first.id,
						verifiedEmail: hold.emailNormalized,
					},
					caller,
				)
			: null;
	await sendOutcome(
		tx,
		services,
		tenantId,
		visits,
		manual ? 'pending' : 'confirmed',
		hold.emailNormalized,
		manageUrl,
		contractSignUrl,
	);
	await audit(tx, { tenantId, actorId: null, action: 'booking.created_online', target: first.id }, caller);
	return {
		appointments: visits.map((v) => visitSummary(v, config.cancellationCutoffHours, now)),
		manageUrl,
		contractSignUrl,
		approvalMode: config.approvalMode,
	};
}
export async function confirm(services: Services, slug: string, caller: Caller, id: string, code: string) {
	await enforceRateLimit(services.limiter, 'booking-confirm:' + id, 20);
	const result = await inPractice(services, slug, caller, async (tx, tenantId, config) => {
		const now = services.now(),
			hold = await tx.selectFrom('auth.bookingHolds').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
		if (!hold || hold.expiresAt <= now || hold.otpAttempts >= 5) throw expire();
		if (!sameBytes(hold.otpHash, codeFor(services, id, code))) {
			const attempts = hold.otpAttempts + 1;
			await tx
				.updateTable('auth.bookingHolds')
				.set({ otpAttempts: attempts, ...(attempts === 5 ? { expiresAt: now, payloadJson: '{}' } : {}) })
				.where('id', '=', id)
				.execute();
			if (attempts === 5)
				await tx
					.updateTable('auth.bookingSlotReservations')
					.set({ releasedAt: now })
					.where('holdId', '=', id)
					.where('releasedAt', 'is', null)
					.execute();
			return { failure: attempts === 5 ? 410 : 422 } as const;
		}
		if (hold.consumedAt) {
			if (!hold.confirmationCiphertext) throw expire();
			return {
				response: confirmedBooking.parse(
					JSON.parse(await services.secrets.open(hold.confirmationCiphertext, 'booking-receipt:' + id)),
				),
			};
		}
		const response = await complete(tx, services, tenantId, config, hold, caller);
		const confirmationCiphertext = await services.secrets.seal(JSON.stringify(response), 'booking-receipt:' + id);
		await tx.updateTable('auth.bookingHolds').set({ confirmationCiphertext }).where('id', '=', id).execute();
		return { response };
	});
	if (result.failure)
		throw new ApiError(result.failure, result.failure === 410 ? 'error.booking.hold_expired' : 'error.ws.invalid_code');
	return result.response!;
}
