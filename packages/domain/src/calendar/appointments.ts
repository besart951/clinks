import type { AppointmentId, InvoiceId, PartyId, SeriesId, UserId } from '../shared/ids.ts';
import type { ReserveState } from './reservation.ts';
import type { TenantOwned, Timestamp } from '../shared/records.ts';

// Appointments and Spitex visits: kinds, statuses, services and the arrival window.

export const appointmentKinds = ['meeting', 'physio', 'spitex', 'other'] as const;

export type AppointmentKind = (typeof appointmentKinds)[number];

export const appointmentStatuses = ['planned', 'confirmed', 'done', 'cancelled'] as const;

export type AppointmentStatus = (typeof appointmentStatuses)[number];

export const spitexServices = ['assessment', 'treatment_care', 'basic_care', 'housekeeping', 'support'] as const;

export type SpitexService = (typeof spitexServices)[number];

export const physioServices = ['general', 'complex', 'home', 'initial'] as const;

export type PhysioService = (typeof physioServices)[number];

export interface ArrivalWindow {
	from: string;
	to: string;
}

export type Appointment = TenantOwned<AppointmentId> & {
	title: string;
	kind: AppointmentKind;
	reserveState?: ReserveState | null;
	bookingTypeId?: string;
	bookingSource?: 'online' | 'internal';
	bookingApprovalStatus?: 'pending' | 'approved' | 'declined';
	status: AppointmentStatus;
	partyId: PartyId | null;
	/** `null` marks an open visit that still needs a staff member. */
	assigneeId: UserId | null;
	start: Timestamp;
	end: Timestamp;
	location: string;
	notes: string;
	seriesId: SeriesId | null;
	durationOnly?: boolean;
	/** Original requested interval, captured when an open visit is placed. */
	preferredTimes?: { start: Timestamp; end: Timestamp } | null;
	planWithdrawn?: boolean;
	visitOrigin?: { date: string; revision: number; conflict?: boolean } | null;
	service: SpitexService | PhysioService | null;
	arrivalWindow: ArrivalWindow | null;
	billedInvoiceId: InvoiceId | null;
	/** Set by the server when the reminder for the current start went out. */
	remindedAt?: Timestamp | null;
};
