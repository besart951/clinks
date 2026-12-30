import type { FontBytes } from '@clinks/pdf/assets';
import { type PdfReclaim, type ReclaimLabels } from './reclaim-input.ts';
import type { Invoice } from '@clinks/domain/invoices';
import type { Rappen } from '@clinks/domain/records';
import type { Tenant } from '@clinks/domain/tenancy';
import type { Address } from '@clinks/domain/address';
import { type Translate } from './labels.ts';

/** Fonts and the colour profile, loaded by the caller: from disk in Node, by URL in the browser. */
export interface PdfAssets extends FontBytes {
	/** sRGB ICC profile for the PDF/A output intent. */
	icc: Uint8Array;
}

export interface PdfParty {
	name: string;
	address: Address;
}

/** A reminder printed instead of the invoice: its level, fee and the amount still open. */
export interface PdfReminder {
	level: number;
	date: string;
	fee: Rappen;
	dueDate: string;
	text: string;
	/** Default interest a year from the reminder's date (Art. 104 OR), when the workspace charges it. */
	interest?: boolean;
	/** Its rate in hundredths of a percent; the statutory 5 % when missing. */
	interestRate?: number;
}

export interface InvoicePdfInput {
	tenant: Pick<Tenant, 'name' | 'address' | 'vatNumber' | 'iban' | 'qrIban' | 'brandColor' | 'logoDataUrl'> & {
		invoiceSettings: Pick<Tenant['invoiceSettings'], 'footer'>;
	};
	recipient: PdfParty | null;
	invoice: Pick<
		Invoice,
		| 'number'
		| 'kind'
		| 'issueDate'
		| 'dueDate'
		| 'lines'
		| 'payments'
		| 'notes'
		| 'serviceFrom'
		| 'serviceTo'
		| 'createdAt'
	> &
		Partial<Pick<Invoice, 'reminders'>>;
	reminder?: PdfReminder;
	/** Physiotherapy billed by tariff: printed as a Rückforderungsbeleg with the parties and tariff lines. */
	reclaim?: { data: PdfReclaim; labels: ReclaimLabels; title: string };
	locale: 'de-CH' | 'en-US';
	t: Translate;
	/** Creation time written into the file and its metadata; fixed in tests. */
	now?: Date;
}
