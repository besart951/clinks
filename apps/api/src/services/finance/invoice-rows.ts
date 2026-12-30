import type { Selectable } from 'kysely';
import type { Database } from '@clinks/db/schema';
import type { AppointmentId, DocumentId, InvoiceId, PartyId, TenantId } from '@clinks/domain/ids';
import { invoiceStatuses, type Invoice, type InvoiceStatus } from '@clinks/domain/invoices';

export type InvoiceRow = Selectable<Database['invoices']>;

export function invoiceStatus(value: string): InvoiceStatus {
	const known = invoiceStatuses.find((entry) => entry === value);
	if (!known) throw new Error(`Unknown invoice status «${value}»`);
	return known;
}

function iso(value: Date | string): string {
	return value instanceof Date ? value.toISOString() : value;
}

/**
 * An invoice as the domain sees it, from its database row: the status and kind checked, the timestamps as ISO text.
 * `date` columns already arrive as text (see @clinks/db client).
 */
export function invoiceFromRow(row: InvoiceRow): Invoice {
	return {
		id: row.id as InvoiceId,
		tenantId: row.tenantId as TenantId,
		revision: row.revision,
		createdAt: iso(row.createdAt),
		updatedAt: iso(row.updatedAt),
		number: row.number,
		kind: row.kind === 'credit_note' ? 'credit_note' : 'invoice',
		partyId: row.partyId as PartyId,
		issueDate: row.issueDate,
		dueDate: row.dueDate,
		status: invoiceStatus(row.status),
		lines: row.lines,
		payments: row.payments,
		reminderLevel: row.reminderLevel,
		reminders: row.reminders ?? [],
		notes: row.notes,
		appointmentIds: row.appointmentIds as AppointmentId[],
		serviceFrom: row.serviceFrom,
		serviceTo: row.serviceTo,
		documentId: row.documentId as DocumentId | null,
		pdfSha256: row.pdfSha256,
		physioCase: row.physioCase ?? null,
	};
}
