import type { HoldInput, ConfirmedBooking } from '@clinks/contracts/booking';
import type { BookingTypeView } from '@clinks/contracts/booking-admin';
export interface BookingAgreementInput {
	tenantId: string;
	templateId: string;
	patientId: string;
	patientName: string;
	requestId: string;
	email: string;
	practiceName: string;
	cancellationHours: number;
}

type Visits = ConfirmedBooking['appointments'];

export interface ConfirmationActions {
	recordDemoPatient(
		tenant: string,
		patient: HoldInput,
		visits: Visits,
		type: BookingTypeView,
	): Promise<{ partyId: string; seriesId: string | null; mismatch: boolean }>;
	issueBookingAgreement(input: BookingAgreementInput): Promise<string | null>;
}
export type ApplyVisits = (tenant: string, visits: Visits) => Promise<void>;
