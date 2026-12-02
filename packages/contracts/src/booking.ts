import { z } from 'zod';
import { bookingTypeView } from './booking-admin.ts';
export * from './booking-admin.ts';
const id = z.uuid(),
	instant = z.iso.datetime({ offset: true });
const address = z.strictObject({
	street: z.string().trim().min(1).max(160),
	houseNumber: z.string().trim().min(1).max(20),
	zip: z.string().trim().min(1).max(16),
	city: z.string().trim().min(1).max(100),
});
export const publicBookingType = z.object(bookingTypeView.shape).pick({
	id: true,
	name: true,
	description: true,
	durationMinutes: true,
	color: true,
	allowSeries: true,
	maxSeriesCount: true,
	assigneeIds: true,
});
export const publicPractice = z.object({
	name: z.string(),
	logoDataUrl: z.string().nullable(),
	address: z.object({ street: z.string(), houseNumber: z.string(), zip: z.string(), city: z.string() }),
	phone: z.string(),
	brandColor: z.string(),
	introText: z.string(),
	cancellationPolicyText: z.string(),
	privacyPolicyUrl: z.string(),
	approvalMode: z.enum(['instant', 'manual']),
	requireBirthday: z.boolean(),
	cancellationCutoffHours: z.number(),
	maxOpenBookingsPerEmail: z.number(),
});
export const publicBooking = z.object({
	practice: publicPractice,
	mediaCatalogUrl: z.url().optional(),
	bookingTypes: z.array(publicBookingType),
	therapists: z.array(z.object({ userId: id, displayName: z.string(), jobTitle: z.string(), avatarColor: z.string() })),
});
export const slotSelection = z.strictObject({ assigneeId: id, startsAt: instant });
export const timeSlot = slotSelection.extend({ endsAt: instant, period: z.enum(['morning', 'midday', 'evening']) });
export const dayAvailability = z.object({
	date: z.iso.date(),
	status: z.enum(['good', 'limited', 'full', 'closed', 'practice_holiday', 'public_holiday']),
	reasonLabel: z.string().nullable(),
	slots: z.array(timeSlot),
});
export const availabilityQuery = z.strictObject({
	typeId: id,
	month: z.string().regex(/^20\d{2}-(?:0[1-9]|1[0-2])$/u),
	assigneeId: id.optional(),
});
export const monthAvailability = z.object({
	days: z.array(dayAvailability),
	nextAvailableDate: z.iso.date().nullable(),
});
export const seriesInput = z.strictObject({
	typeId: id,
	first: slotSelection,
	rhythm: z.enum(['weekly', 'biweekly']),
	count: z.int().min(2).max(12),
});
export const seriesView = z.array(z.object({ requestedDate: z.iso.date(), alternative: z.boolean(), slot: timeSlot }));
const cleanText = (value: string) =>
	Array.from(value)
		.filter((c) => c.charCodeAt(0) >= 32 || c === '\n')
		.join('')
		.trim();
export function normalizeBookingPhone(phone: string) {
	const digits = phone.replace(/[() .-]/gu, '');
	return digits.startsWith('00') ? '+' + digits.slice(2) : /^0\d{9}$/.test(digits) ? '+41' + digits.slice(1) : digits;
}
export const holdInput = z.strictObject({
	typeId: id,
	slots: z.array(slotSelection).min(1).max(12),
	firstName: z.string().trim().min(1).max(100),
	lastName: z.string().trim().min(1).max(100),
	email: z.email().max(254),
	phone: z
		.string()
		.max(50)
		.refine((p) => /^\+[1-9]\d{6,14}$/.test(normalizeBookingPhone(p))),
	address,
	privacyAccepted: z.literal(true),
	cancellationPolicyAccepted: z.literal(true),
	birthday: z.iso.date().optional(),
	hasPrescription: z.enum(['yes', 'no', 'self_payer']).optional(),
	payerKind: z.enum(['kvg', 'uvg', 'self_payer']).optional(),
	note: z.string().max(300).optional(),
	website: z.string().max(200).optional(),
});
export const sanitizedBookingNote = (text: string | undefined) => cleanText(text ?? '');
export const holdResponse = z.object({ holdId: id, expiresAt: instant });
export const confirmInput = z.strictObject({ code: z.string().regex(/^\d{6}$/u) });
export const bookedVisit = z.object({
	appointmentId: id,
	startsAt: instant,
	endsAt: instant,
	assigneeId: id.nullable(),
	status: z.string(),
	canSelfManage: z.boolean(),
	cutoffAt: instant,
});
export const confirmedBooking = z.object({
	appointments: z.array(bookedVisit),
	manageUrl: z.url(),
	contractSignUrl: z.url().nullable(),
	approvalMode: z.enum(['instant', 'manual']),
});
export const manageView = z.object({
	appointments: z.array(bookedVisit),
	practiceName: z.string(),
	phone: z.string(),
	slugOrToken: z.string(),
	typeId: id,
});
export const cancelInput = z.strictObject({ appointmentId: id.optional() });
export const rescheduleInput = z.strictObject({ appointmentId: id, slot: slotSelection });
export type HoldInput = z.infer<typeof holdInput>;
export type PublicBooking = z.infer<typeof publicBooking>;
export type ConfirmedBooking = z.infer<typeof confirmedBooking>;
export type ManageBooking = z.infer<typeof manageView>;
