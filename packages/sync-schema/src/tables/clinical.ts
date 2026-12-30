import { text, type Column, type SyncedTable } from './columns.ts';

const clinicalNoteColumns = [
	text('kind', 'kind'),
	{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
	{ column: 'appointment_id', field: 'appointmentId', type: 'uuid', nullable: true, references: 'appointments' },
	{ column: 'date', field: 'date', type: 'date' },
	{ column: 'author_id', field: 'authorId', type: 'uuid', references: 'users' },
	text('subjective', 'subjective'),
	text('objective', 'objective'),
	text('assessment', 'assessment'),
	text('plan', 'plan'),
] as const satisfies readonly Column[];

export const clinicalTables = {
	prescriptions: {
		read: 'physio.read',
		write: 'physio.write',
		audit: 'prescription',
		columns: [
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			text('doctor', 'doctor'),
			text('diagnosis', 'diagnosis'),
			text('tariff', 'tariff'),
			{ column: 'sessions_prescribed', field: 'sessionsPrescribed', type: 'integer' },
			{ column: 'issued_on', field: 'issuedOn', type: 'date' },
			{ column: 'valid_until', field: 'validUntil', type: 'date' },
		],
	},
	physio_notes: { read: 'physio.read', write: 'physio.write', audit: 'note', columns: clinicalNoteColumns },
	spitex_notes: { read: 'spitex.read', write: 'spitex.write', audit: 'note', columns: clinicalNoteColumns },
	time_entries: {
		read: 'spitex.read',
		write: 'spitex.write',
		audit: null,
		columns: [
			{ column: 'user_id', field: 'userId', type: 'uuid', references: 'users' },
			{ column: 'appointment_id', field: 'appointmentId', type: 'uuid', nullable: true, references: 'appointments' },
			{ column: 'date', field: 'date', type: 'date' },
			{ column: 'minutes', field: 'minutes', type: 'integer' },
			text('description', 'description'),
		],
	},
} as const satisfies Record<string, SyncedTable>;
