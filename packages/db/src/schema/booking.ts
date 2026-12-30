import type {
	AvailabilityOverride,
	AvailabilityRule,
	BookingSettings,
	BookingType,
	BookingTypeAssignee,
} from '@clinks/domain/booking';
import type { Defaulted, Json, SyncedRow, Timestamp } from './columns.ts';

export interface BookingTables {
	bookingSettings: SyncedRow & Omit<BookingSettings, 'notifyEmails'> & { notifyEmails: Json<string[], undefined> };
	bookingTypes: SyncedRow & BookingType;
	bookingTypeAssignees: SyncedRow & BookingTypeAssignee;
	availabilityRules: SyncedRow & AvailabilityRule;
	availabilityOverrides: SyncedRow & AvailabilityOverride;
	'auth.bookingPublicRoutes': {
		tenantId: string;
		slug: string | null;
		enabled: boolean;
		publicToken: string;
		updatedAt: Timestamp;
	};
	'auth.bookingRecipients': { appointmentId: string; tenantId: string; email: string };
	'auth.bookingHolds': {
		id: string;
		tenantId: string;
		bookingTypeId: string;
		slots: Json<{ assigneeId: string; startsAt: string; endsAt: string }[]>;
		emailNormalized: string;
		payloadJson: Json<Record<string, unknown>>;
		confirmationCiphertext: Defaulted<string | null>;
		otpHash: Uint8Array;
		otpAttempts: Defaulted<number>;
		otpResendCount: Defaulted<number>;
		lastSentAt: Timestamp;
		ipHash: Defaulted<string | null>;
		expiresAt: Date;
		consumedAt: Defaulted<Date | null>;
		createdAt: Timestamp;
	};
	'auth.bookingSlotReservations': {
		id: string;
		tenantId: string;
		assigneeId: string;
		holdId: Defaulted<string | null>;
		appointmentId: Defaulted<string | null>;
		effectiveStart: Date;
		effectiveEnd: Date;
		expiresAt: Defaulted<Date | null>;
		releasedAt: Defaulted<Date | null>;
	};
}
