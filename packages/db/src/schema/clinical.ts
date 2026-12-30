import type { SyncedRow } from './columns.ts';

type SyncedNote = SyncedRow & {
	kind: string;
	partyId: string;
	appointmentId: string | null;
	date: string;
	authorId: string;
	subjective: string;
	objective: string;
	assessment: string;
	plan: string;
};

export interface ClinicalTables {
	prescriptions: SyncedRow & {
		partyId: string;
		doctor: string;
		diagnosis: string;
		tariff: string;
		sessionsPrescribed: number;
		issuedOn: string;
		validUntil: string;
	};
	physio_notes: SyncedNote;
	spitex_notes: SyncedNote;
	time_entries: SyncedRow & {
		userId: string;
		appointmentId: string | null;
		date: string;
		minutes: number;
		description: string;
	};
}
