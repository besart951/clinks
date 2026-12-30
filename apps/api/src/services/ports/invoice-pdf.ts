import type { PhysioBillingData } from '@clinks/domain/physio-billing';
import type { InvoicePdfInput } from '@clinks/invoice-pdf/render';

export type InvoicePrint = Omit<InvoicePdfInput, 't' | 'reclaim'> & { physio: PhysioBillingData | null };
export type PrintInvoice = (input: InvoicePrint) => Promise<{ name: string; bytes: Uint8Array }>;
