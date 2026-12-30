import type { TenantId } from '@clinks/domain/ids';
import type { BankEntryView, BankImportView } from '@clinks/contracts/finance';
import type { InvoiceSend } from '@clinks/domain/invoices';
/** The demo's send log: the server keeps the link token's hash in its own table, the demo keeps it on the row. */
export type MockInvoiceSend = InvoiceSend & { token: string | null; attempts: number };

/** The demo's bank files and their credits (apps/api: bank_imports, bank_entries). */
export type MockBankImport = Omit<BankImportView, 'repeated'> & {
	tenantId: TenantId;
	sha256: string;
	documentId: string;
};
export type MockBankEntry = Omit<BankEntryView, 'suggestions'> & { tenantId: TenantId; bankRef: string };
