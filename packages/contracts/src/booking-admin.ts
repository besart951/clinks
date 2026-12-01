import { z } from 'zod';

import { swissCantons } from '@clinks/domain/swiss-holidays';
export const bookingCantons = swissCantons;
export const bookingColors = ['emerald', 'blue', 'teal', 'violet', 'amber', 'slate'] as const;
const revision = z.int().positive();
const id = z.uuid();
export const bookingSlug = z.string().regex(/^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$/u);
export const bookingSettingsInput = z.strictObject({
	enabled: z.boolean(),
	slug: bookingSlug.nullable(),
	publicPhone: z
		.string()
		.trim()
		.max(50)
		.refine((p) => !p || /^[+0-9][0-9() .-]*$/u.test(p)),
	approvalMode: z.enum(['instant', 'manual']),
	slotStepMinutes: z.union([z.literal(5), z.literal(10), z.literal(15), z.literal(20), z.literal(30), z.literal(60)]),
	minNoticeMinutes: z.int().min(0).max(43200),
	maxHorizonDays: z.int().min(1).max(365),
	cancellationCutoffHours: z.int().min(0).max(168),
	requireBirthday: z.boolean(),
	canton: z.enum(bookingCantons).nullable(),
	autoBlockCantonHolidays: z.boolean(),
	introText: z.string().trim().max(3000),
	cancellationPolicyText: z.string().trim().max(3000),
	privacyPolicyUrl: z.union([z.literal(''), z.url({ protocol: /^https?$/u }).max(2048)]),
	defaultContractTemplateId: id.nullable(),
	maxOpenBookingsPerEmail: z.int().min(1).max(30),
	notifyEmails: z.array(z.email().max(254)).max(20),
	revision,
});
export const bookingSettingsView = bookingSettingsInput.extend({ publicToken: z.string().min(1) });
export const bookingTypeInput = z
	.strictObject({
		name: z.string().trim().min(1).max(120),
		description: z.string().trim().max(1500),
		service: z.enum(['initial', 'general', 'complex', 'home']).nullable(),
		durationMinutes: z.int().min(10).max(240),
		bufferBeforeMinutes: z.int().min(0).max(60),
		bufferAfterMinutes: z.int().min(0).max(60),
		color: z.enum(bookingColors),
		onlineBookable: z.boolean(),
		allowSeries: z.boolean(),
		maxSeriesCount: z.int().min(1).max(12),
		position: z.int().min(0).max(32767),
		assigneeIds: z
			.array(id)
			.max(500)
			.refine((values) => new Set(values).size === values.length),
	})
	.refine((row) => (row.allowSeries ? row.maxSeriesCount >= 2 : row.maxSeriesCount === 1), {
		path: ['maxSeriesCount'],
	});
export const bookingTypeView = bookingTypeInput.safeExtend({ id, archived: z.boolean(), revision });
export const updateBookingTypeInput = bookingTypeInput.safeExtend({ revision });
const startMinute = z.int().min(0).max(1439);
const endMinute = z.int().min(1).max(1440);
export const availabilityRuleInput = z
	.strictObject({
		weekday: z.int().min(1).max(7),
		startMinute,
		endMinute,
		validFrom: z.iso.date().nullable(),
		validUntil: z.iso.date().nullable(),
		bookableOnline: z.boolean(),
	})
	.refine((r) => r.endMinute > r.startMinute && (!r.validFrom || !r.validUntil || r.validFrom <= r.validUntil));
export const availabilityWeekInput = z
	.strictObject({ rules: z.array(availabilityRuleInput).max(250) })
	.refine(
		({ rules }) =>
			!rules.some((a, i) =>
				rules
					.slice(i + 1)
					.some(
						(b) =>
							a.weekday === b.weekday &&
							a.startMinute < b.endMinute &&
							b.startMinute < a.endMinute &&
							(!a.validUntil || !b.validFrom || a.validUntil >= b.validFrom) &&
							(!b.validUntil || !a.validFrom || b.validUntil >= a.validFrom),
					),
			),
		{ path: ['rules'] },
	);
export const availabilityOverrideInput = z
	.strictObject({
		userId: id.nullable(),
		kind: z.enum(['vacation', 'absence', 'practice_holiday', 'public_holiday', 'custom_hours']),
		startsOn: z.iso.date(),
		endsOn: z.iso.date(),
		startMinute: startMinute.nullable(),
		endMinute: endMinute.nullable(),
		label: z.string().trim().max(200),
	})
	.refine(
		(o) =>
			o.startsOn <= o.endsOn &&
			(o.startMinute === null ? o.endMinute === null : o.endMinute !== null && o.startMinute < o.endMinute) &&
			(!['practice_holiday', 'public_holiday'].includes(o.kind) || o.userId === null) &&
			(o.kind !== 'custom_hours' || o.startMinute !== null),
	);
export const saveOverrideInput = availabilityOverrideInput.safeExtend({ confirmConflicts: z.boolean().optional() });
export const availabilityOverrideView = availabilityOverrideInput.safeExtend({ id });
export const bookingConflict = z.object({
	appointmentId: id,
	startsAt: z.iso.datetime({ offset: true }),
	patientName: z.string(),
});
export const saveOverrideResult = z.object({
	override: availabilityOverrideView.nullable(),
	conflicts: z.array(bookingConflict),
});
export const importHolidaysInput = z.strictObject({
	canton: z.enum(bookingCantons),
	year: z.int().min(1900).max(2199),
});
export const bookingTherapist = z.object({ userId: id, displayName: z.string() });
export const bookingInboxItem = z.object({
	appointmentId: id,
	partyId: id,
	patientName: z.string(),
	bookingTypeName: z.string(),
	startsAt: z.iso.datetime({ offset: true }),
	endsAt: z.iso.datetime({ offset: true }),
	seriesId: id.nullable(),
	hasPrescription: z.enum(['yes', 'no', 'self_payer']).nullable(),
	payerKind: z.enum(['kvg', 'uvg', 'self_payer']).nullable(),
	note: z.string(),
	addressMismatchWarning: z.boolean(),
});
export const inboxDecision = z.strictObject({ note: z.string().trim().max(1000).optional() });
export type BookingSettingsInput = z.infer<typeof bookingSettingsInput>;
export type BookingSettingsView = z.infer<typeof bookingSettingsView>;
export type BookingTypeInput = z.infer<typeof bookingTypeInput>;
export type BookingTypeView = z.infer<typeof bookingTypeView>;
export type AvailabilityRuleInput = z.infer<typeof availabilityRuleInput>;
export type AvailabilityOverrideInput = z.infer<typeof availabilityOverrideInput>;
export type AvailabilityOverrideView = z.infer<typeof availabilityOverrideView>;
export type BookingConflict = z.infer<typeof bookingConflict>;
export type BookingTherapist = z.infer<typeof bookingTherapist>;
export type BookingInboxItem = z.infer<typeof bookingInboxItem>;
