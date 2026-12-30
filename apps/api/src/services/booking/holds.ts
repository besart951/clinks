import {
	confirmedBooking,
	normalizeBookingPhone,
	sanitizedBookingNote,
	type HoldInput,
} from '@clinks/contracts/booking';
import type { Tx } from '@clinks/db/scope';
import {
	allowsSeries,
	bookingCodeAttempts,
	canResendCode,
	holdDurationMs,
	requestedSlots,
	reservationBounds,
} from '@clinks/domain/booking-reservations';
import { sql } from 'kysely';
import { randomInt } from 'node:crypto';
import { hashSecret, sameBytes, uuid } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import { enforceRateLimit } from '../../rate-limit.ts';
import type { Caller, Services, WithConfig, WithSecrets } from '../context.ts';
import { ipHash } from '../newsletter/consents.ts';
import { reserveStaff } from '../staff-lock.ts';
import { availability } from './availability.ts';
import { conflict } from './booking-errors.ts';
import { complete } from './confirmation.ts';
import type { IssueBookingContract } from './contract.ts';
import { sendCode } from './messages.ts';
import { inPractice } from './public-access.ts';
import { bookingConflict, emailLimitLock, expire, releaseExpired } from './reservations.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'limiter'> &
	WithConfig<'MAIL_FROM' | 'WEB_ORIGIN'> &
	WithSecrets<'deriveToken' | 'open' | 'seal'>;

const codeFor = (services: Dependencies, id: string, code: string) =>
	hashSecret(services.secrets.deriveToken(id + ':' + code, 'booking-code'));
const newCode = () => String(randomInt(100000, 1000000));
async function activeHold(tx: Tx, id: string, now: Date) {
	const hold = await tx.selectFrom('auth.bookingHolds').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
	if (!hold || hold.consumedAt || hold.expiresAt <= now || hold.otpAttempts >= bookingCodeAttempts) throw expire();
	return hold;
}
export async function createHold(services: Dependencies, slug: string, caller: Caller, input: HoldInput) {
	const email = input.email.trim().toLowerCase();
	await enforceRateLimit(services.limiter, 'booking-hold-ip:' + caller.ip, 20);
	await enforceRateLimit(services.limiter, 'booking-hold-email:' + hashSecret(email).toString('hex'), 10);
	return inPractice(services, slug, caller, async (tx, tenantId, config) => {
		const now = services.now(),
			id = uuid(),
			expiresAt = new Date(now.valueOf() + holdDurationMs),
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
		if (!allowsSeries(state.type, input.slots.length)) throw new ApiError(400, 'error.validation');
		const quotas = await sql<{
			count: number;
		}>`select (coalesce((select sum(jsonb_array_length(slots)) from auth.booking_holds where email_normalized=${email} and consumed_at is null and expires_at>${now}),0)
    +(select count(*) from auth.booking_recipients r join appointments a on a.id=r.appointment_id where r.email=${email} and a.status in ('planned','confirmed') and a.starts_at>${now}))::int as count`.execute(
			tx,
		);
		if (quotas.rows[0].count + input.slots.length > config.maxOpenBookingsPerEmail)
			throw new ApiError(429, 'error.booking.quota');
		const slots = requestedSlots(state, input.slots);
		if (!slots) throw conflict();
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
export async function resend(services: Dependencies, slug: string, caller: Caller, id: string) {
	return inPractice(services, slug, caller, async (tx, tenantId) => {
		const now = services.now(),
			hold = await activeHold(tx, id, now);
		if (!canResendCode(hold.otpResendCount, +hold.lastSentAt, +now))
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
export async function confirm(
	services: Dependencies & { issueContract: IssueBookingContract },
	slug: string,
	caller: Caller,
	id: string,
	code: string,
) {
	await enforceRateLimit(services.limiter, 'booking-confirm:' + id, 20);
	const result = await inPractice(services, slug, caller, async (tx, tenantId, config) => {
		const now = services.now(),
			hold = await tx.selectFrom('auth.bookingHolds').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
		if (!hold || hold.expiresAt <= now || hold.otpAttempts >= bookingCodeAttempts) throw expire();
		if (!sameBytes(hold.otpHash, codeFor(services, id, code))) {
			const attempts = hold.otpAttempts + 1;
			await tx
				.updateTable('auth.bookingHolds')
				.set({
					otpAttempts: attempts,
					...(attempts === bookingCodeAttempts ? { expiresAt: now, payloadJson: '{}' } : {}),
				})
				.where('id', '=', id)
				.execute();
			if (attempts === bookingCodeAttempts)
				await tx
					.updateTable('auth.bookingSlotReservations')
					.set({ releasedAt: now })
					.where('holdId', '=', id)
					.where('releasedAt', 'is', null)
					.execute();
			return { failure: attempts === bookingCodeAttempts ? 410 : 422 } as const;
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
