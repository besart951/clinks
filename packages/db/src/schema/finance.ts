import type { Invoice, PhysioCase } from '@clinks/domain/invoices';
import type { PointValue } from '@clinks/domain/physio-tariff';
import type { ColumnType } from 'kysely';
import type { Defaulted, Json, SyncedRow } from './columns.ts';

export interface FinanceTables {
	bankImports: {
		id: string;
		tenantId: string;
		fileName: string;
		kind: 'camt.053' | 'camt.054';
		sha256: string;
		documentId: string;
		importedAt: Date;
		importedBy: string | null;
		credits: number;
		booked: number;
		duplicates: number;
	};
	bankEntries: {
		id: string;
		tenantId: string;
		importId: string;
		bankRef: string;
		bookedOn: string;
		amount: number;
		currency: string;
		reference: string;
		debtor: string;
		info: string;
		status: 'booked' | 'open' | 'ignored';
		invoiceId: string | null;
	};
	invoiceSends: {
		id: string;
		tenantId: string;
		invoiceId: string;
		kind: 'invoice' | 'reminder';
		level: number | null;
		documentId: string;
		recipient: string;
		method: 'attachment' | 'link';
		sentAt: Date;
		sentBy: string | null;
		linkExpiresAt: Date | null;
		openedAt: Date | null;
		openCount: Defaulted<number>;
		outboxId: ColumnType<string | null, string | null | undefined, string | null>;
	};
	invoices: SyncedRow & {
		number: string;
		kind: string;
		partyId: string;
		issueDate: string;
		dueDate: string;
		status: string;
		lines: Json<Invoice['lines']>;
		payments: Json<Invoice['payments']>;
		reminderLevel: Defaulted<number>;
		notes: string;
		appointmentIds: Json<Invoice['appointmentIds']>;
		serviceFrom: string | null;
		serviceTo: string | null;
		documentId: string | null;
		pdfSha256: string | null;
		reminders: Json<Invoice['reminders'], undefined>;
		physioCase: Json<PhysioCase | null, undefined>;
	};
	physio_tariff_settings: SyncedRow & {
		canton: string | null;
		gln: Defaulted<string>;
		zsr: Defaulted<string>;
		pointValues: Json<PointValue[]>;
	};
	expenses: SyncedRow & {
		date: string;
		description: string;
		supplier: string;
		category: string;
		amount: number;
		vatRate: number;
		receiptId: string | null;
		status: string;
	};
}
