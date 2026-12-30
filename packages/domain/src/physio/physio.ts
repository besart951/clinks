import type { AppointmentId, NoteId, PartyId, PrescriptionId, UserId } from '../shared/ids.ts';
import type { CalendarDate, TenantOwned } from '../shared/records.ts';

// Physio prescriptions and clinical notes.

export const physioTariffs = ['7301', '7311', '7350'] as const;

export type PhysioTariff = (typeof physioTariffs)[number];

export type Prescription = TenantOwned<PrescriptionId> & {
	partyId: PartyId;
	doctor: string;
	diagnosis: string;
	tariff: PhysioTariff;
	sessionsPrescribed: number;
	issuedOn: CalendarDate;
	validUntil: CalendarDate;
};

export type ClinicalNoteKind = 'physio' | 'spitex';

export type ClinicalNote = TenantOwned<NoteId> & {
	kind: ClinicalNoteKind;
	partyId: PartyId;
	appointmentId: AppointmentId | null;
	date: CalendarDate;
	authorId: UserId;
	subjective: string;
	objective: string;
	assessment: string;
	plan: string;
};
