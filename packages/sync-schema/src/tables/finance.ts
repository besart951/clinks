import { text, type SyncedTable } from './columns.ts';

export const financeTables = {
	invoices: {
		read: 'finance.read',
		write: 'finance.write',
		audit: 'invoice',
		columns: [
			text('number', 'number'),
			text('kind', 'kind'),
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			{ column: 'issue_date', field: 'issueDate', type: 'date' },
			{ column: 'due_date', field: 'dueDate', type: 'date' },
			text('status', 'status'),
			{ column: 'lines', field: 'lines', type: 'json' },
			{ column: 'payments', field: 'payments', type: 'json' },
			{ column: 'reminder_level', field: 'reminderLevel', type: 'integer', serverSet: true },
			{ column: 'reminders', field: 'reminders', type: 'json', serverSet: true },
			text('notes', 'notes'),
			{ column: 'appointment_ids', field: 'appointmentIds', type: 'json' },
			{ column: 'service_from', field: 'serviceFrom', type: 'date', nullable: true },
			{ column: 'service_to', field: 'serviceTo', type: 'date', nullable: true },
			{ column: 'document_id', field: 'documentId', type: 'uuid', nullable: true, serverSet: true },
			{ column: 'pdf_sha256', field: 'pdfSha256', type: 'text', nullable: true, serverSet: true },
			{ column: 'physio_case', field: 'physioCase', type: 'json', nullable: true, optional: true },
		],
	},
	physio_tariff_settings: {
		read: 'finance.read',
		write: 'settings.manage',
		audit: 'tariff_settings',
		columns: [
			{ column: 'canton', field: 'canton', type: 'text', nullable: true },
			text('gln', 'gln'),
			text('zsr', 'zsr'),
			{ column: 'point_values', field: 'pointValues', type: 'json' },
		],
	},
	expenses: {
		read: 'finance.read',
		write: 'finance.write',
		audit: 'expense',
		columns: [
			{ column: 'date', field: 'date', type: 'date' },
			text('description', 'description'),
			text('supplier', 'supplier'),
			text('category', 'category'),
			{ column: 'amount', field: 'amount', type: 'integer' },
			{ column: 'vat_rate', field: 'vatRate', type: 'integer' },
			{ column: 'receipt_id', field: 'receiptId', type: 'uuid', nullable: true, references: 'documents' },
			text('status', 'status'),
		],
	},
} as const satisfies Record<string, SyncedTable>;
