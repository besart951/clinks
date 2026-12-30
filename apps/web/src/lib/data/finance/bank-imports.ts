import type { BankEntryView, BankImportView } from '@clinks/contracts/finance';
import type { InvoiceId } from '@clinks/domain/ids';
import type { ApiRequests } from '../http.ts';

/** Bank files (camt.053/054) and the credits still to assign: on the API. */
export class RemoteBankImports implements BankImportsService {
	readonly #client: ApiRequests;
	constructor(client: ApiRequests) {
		this.#client = client;
	}

	/** Imports one file read as text; a file imported before comes back with `repeated`. */
	import(file: { name: string; content: string }): Promise<BankImportView> {
		const input = { fileName: file.name, content: file.content };
		return this.#client.request<BankImportView>('POST', '/finance/bank-imports', input);
	}

	imports(): Promise<BankImportView[]> {
		return this.#client.request<BankImportView[]>('GET', '/finance/bank-imports');
	}

	openEntries(): Promise<BankEntryView[]> {
		return this.#client.request<BankEntryView[]>('GET', '/finance/bank-entries');
	}

	assign(entryId: string, invoiceId: InvoiceId): Promise<void> {
		return this.#client.request<void>('POST', `/finance/bank-entries/${entryId}/assign`, { invoiceId });
	}

	/** Finance records the API keeps outside sync, for the data export; the demo's export already holds them. */
	exportAll(): Promise<Record<string, unknown[]>> {
		return this.#client.request<Record<string, unknown[]>>('GET', '/finance/export');
	}

	ignore(entryId: string): Promise<void> {
		return this.#client.request<void>('POST', `/finance/bank-entries/${entryId}/ignore`, {});
	}
}

/** The screens' view of it: `RemoteBankImports` on the API, `MockBankImports` in the demo. */
export interface BankImportsService {
	import(file: { name: string; content: string }): Promise<BankImportView>;
	imports(): Promise<BankImportView[]>;
	openEntries(): Promise<BankEntryView[]>;
	assign(entryId: string, invoiceId: InvoiceId): Promise<void>;
	exportAll(): Promise<Record<string, unknown[]>>;
	ignore(entryId: string): Promise<void>;
}
