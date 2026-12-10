import type {
	AppointmentId,
	DocumentId,
	ExpenseId,
	InvoiceId,
	InvoiceSendId,
	PartyId,
	PrescriptionId,
	TenantId,
	UserId,
} from './ids.ts';
import type { BillingMode } from './party-facets.ts';
import type { PhysioLaw, TreatmentReason } from './physio-tariff.ts';
import type { CalendarDate, Rappen, TenantOwned, Timestamp } from './records.ts';

// Invoices with their lines, payments, reminders and sends, and expenses.

export const vatRates = [810, 260, 380, 0] as const;

/** VAT rate in basis points, so 8.1 % = 810. */
export type VatRate = (typeof vatRates)[number];

export interface InvoiceLine {
	description: string;
	quantity: number;
	unitPrice: Rappen;
	vatRate: VatRate;
	/** A tariff line (`physio-tariff.ts`): tariff type, code, points and point value in thousandths of a franc. */
	tariff?: string;
	code?: string;
	points?: number;
	pointValue?: number;
	/** The day the service was given and who gave it. */
	date?: CalendarDate;
	providerId?: UserId | null;
}

/** What an invoice for physiotherapy states about the case (generalInvoice 5.0 law, treatment, referrer). */
export interface PhysioCase {
	law: PhysioLaw;
	reason: TreatmentReason;
	prescriptionId: PrescriptionId | null;
	referrerGln: string;
	diagnosis: string;
	billingMode: BillingMode;
	/** The patient's sex as the insurer records it (generalInvoice `patient/@sex`). */
	sex: 'female' | 'male' | null;
}

export interface Payment {
	date: CalendarDate;
	amount: Rappen;
	/** The bank file entry it was booked from; absent for payments entered by hand. */
	entryId?: string;
}

export const invoiceStatuses = ['draft', 'open', 'partially_paid', 'paid', 'overdue', 'reminded', 'cancelled'] as const;

export type InvoiceStatus = (typeof invoiceStatuses)[number];

/** A reminder sent for an invoice: its own payment deadline, fee and archived PDF; set by the server. */
export interface InvoiceReminder {
	level: number;
	date: CalendarDate;
	dueDate: CalendarDate;
	fee: Rappen;
	documentId: DocumentId | null;
}

export type Invoice = TenantOwned<InvoiceId> & {
	number: string;
	kind: 'invoice' | 'credit_note';
	partyId: PartyId;
	issueDate: CalendarDate;
	dueDate: CalendarDate;
	status: InvoiceStatus;
	lines: InvoiceLine[];
	payments: Payment[];
	reminderLevel: number;
	/** The reminders sent through CLinks; older invoices only have `reminderLevel`. */
	reminders: InvoiceReminder[];
	notes: string;
	appointmentIds: AppointmentId[];
	/** What the invoice bills, from–to (Art. 26 MWSTG); `null` on invoices made before it was asked. */
	serviceFrom: CalendarDate | null;
	serviceTo: CalendarDate | null;
	/** The PDF/A archived when the invoice was issued, and its SHA-256; set by the server. */
	documentId: DocumentId | null;
	pdfSha256: string | null;
	/** Physiotherapy billed by tariff: the case data; `null` on every other invoice. */
	physioCase?: PhysioCase | null;
};

/** Where a mail of the outbox stands: waiting, handed to the mail server, refused or bounced, or held back. */
export type MailDelivery = 'queued' | 'sent' | 'bounced' | 'failed' | 'suppressed';

/** One invoice or reminder sent by e-mail; link openings are counted, nothing else is tracked. */
export interface InvoiceSend {
	id: InvoiceSendId;
	tenantId: TenantId;
	invoiceId: InvoiceId;
	kind: 'invoice' | 'reminder';
	/** Reminder level; null for the invoice itself. */
	level: number | null;
	documentId: DocumentId;
	recipient: string;
	method: DeliveryMethod;
	sentAt: Timestamp;
	/** Name of the person who sent it. */
	sentBy: string;
	linkExpiresAt: Timestamp | null;
	openedAt: Timestamp | null;
	openCount: number;
	delivery: MailDelivery;
}

export const expenseCategories = [
	'material',
	'rent',
	'vehicle',
	'insurance',
	'it',
	'advertising',
	'travel',
	'other',
] as const;

export type ExpenseCategory = (typeof expenseCategories)[number];

export type Expense = TenantOwned<ExpenseId> & {
	date: CalendarDate;
	description: string;
	supplier: string;
	category: ExpenseCategory;
	amount: Rappen;
	vatRate: VatRate;
	receiptId: DocumentId | null;
	status: 'open' | 'booked';
};

/** How an invoice or reminder reaches the recipient by e-mail. */
export type DeliveryMethod = 'attachment' | 'link';
