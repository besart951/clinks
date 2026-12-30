import type { SwissCanton } from '../shared/swiss-holidays.ts';

export type BookingSettings = {
	enabled: boolean;
	slug: string | null;
	publicToken: string;
	approvalMode: 'instant' | 'manual';
	slotStepMinutes: number;
	minNoticeMinutes: number;
	maxHorizonDays: number;
	cancellationCutoffHours: number;
	requireBirthday: boolean;
	canton: SwissCanton | null;
	autoBlockCantonHolidays: boolean;
	publicPhone: string;
	introText: string;
	cancellationPolicyText: string;
	privacyPolicyUrl: string;
	defaultContractTemplateId: string | null;
	maxOpenBookingsPerEmail: number;
	notifyEmails: string[];
};
export type BookingType = {
	id: string;
	name: string;
	description: string;
	service: 'initial' | 'general' | 'complex' | 'home' | null;
	durationMinutes: number;
	bufferBeforeMinutes: number;
	bufferAfterMinutes: number;
	color: string;
	onlineBookable: boolean;
	allowSeries: boolean;
	maxSeriesCount: number;
	position: number;
	archived: boolean;
};
export type BookingTypeAssignee = { bookingTypeId: string; userId: string };
export type AvailabilityRule = {
	userId: string;
	weekday: number;
	startMinute: number;
	endMinute: number;
	validFrom: string | null;
	validUntil: string | null;
	bookableOnline: boolean;
};
export const overrideKinds = ['vacation', 'absence', 'practice_holiday', 'public_holiday', 'custom_hours'] as const;
export type AvailabilityOverride = {
	userId: string | null;
	kind: (typeof overrideKinds)[number];
	startsOn: string;
	endsOn: string;
	startMinute: number | null;
	endMinute: number | null;
	label: string;
};
export type SlotPeriod = 'morning' | 'midday' | 'evening';
export type PublicTimeSlot = { assigneeId: string; startsAt: string; endsAt: string; period: SlotPeriod };
export type DayAvailabilitySummary = {
	date: string;
	status: 'good' | 'limited' | 'full' | 'closed' | 'practice_holiday' | 'public_holiday';
	reasonLabel: string | null;
	slots: PublicTimeSlot[];
};
export type SeriesSuggestion = { requestedDate: string; alternative: boolean; slot: PublicTimeSlot };
export type OverrideConflict = { appointmentId: string; startsAt: string; patientName: string };
export type PublicBookingState = { days: DayAvailabilitySummary[]; nextAvailableDate: string | null };
export type BusyInterval = { assigneeId: string | null; startsAt: string; endsAt: string; status?: string };
export type AvailabilityInput = {
	now: string;
	settings: Pick<
		BookingSettings,
		'slotStepMinutes' | 'minNoticeMinutes' | 'maxHorizonDays' | 'canton' | 'autoBlockCantonHolidays'
	>;
	type: Pick<
		BookingType,
		'durationMinutes' | 'bufferBeforeMinutes' | 'bufferAfterMinutes' | 'allowSeries' | 'maxSeriesCount'
	>;
	assigneeIds: readonly string[];
	rules: readonly AvailabilityRule[];
	overrides: readonly AvailabilityOverride[];
	busy: readonly BusyInterval[];
};

export const bookingStarterTypes = [
	{ key: 'initial', service: 'initial', label: 'ui.ws.booking.seed_initial', duration: 45, count: 1 },
	{ key: 'general', service: 'general', label: 'ui.ws.booking.seed_followup', duration: 30, count: 1 },
	{ key: 'complex', service: 'complex', label: 'ui.ws.booking.seed_complex', duration: 45, count: 1 },
	{ key: 'followup-series', service: 'general', label: 'ui.ws.booking.seed_series', duration: 30, count: 6 },
] as const;

export function bookingRecipients(addresses: readonly string[]) {
	return [...new Set(addresses.map((email) => email.toLowerCase()))];
}
