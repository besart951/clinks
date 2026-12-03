import type { Invoice } from '@clinks/domain/types';
import type { ApiClient } from './api-client.ts';
import { bytesOf } from './data-url.ts';
import { MockApiError } from './database.ts';
import type { FileStore } from '../platform/types.ts';

/** Where the archived PDF/A of an issued invoice is read from: the API, or in the demo its document. */
export type InvoicePdfUrl = (invoice: Pick<Invoice, 'id' | 'documentId'> & { documentId: string }) => Promise<string>;

/** The API answers with a short-lived link; the finance right is enough. */
export function remoteInvoicePdfUrl(client: ApiClient): InvoicePdfUrl {
	return async (invoice) => (await client.request<{ url: string }>('GET', `/finance/invoices/${invoice.id}/pdf`)).url;
}

/** The archived PDF/A of an issued invoice, as a file to show or save. */
export class InvoiceFiles {
	readonly #url: InvoicePdfUrl;
	readonly #files: FileStore;
	readonly #t: (key: string) => string;
	constructor(url: InvoicePdfUrl, files: FileStore, t: (key: string) => string) {
		this.#url = url;
		this.#files = files;
		this.#t = t;
	}

	async pdf(invoice: Pick<Invoice, 'id' | 'number' | 'documentId'>): Promise<File> {
		if (!invoice.documentId) throw new MockApiError('not_found', this.#t('error.ws.not_found'));
		const url = await this.#url({ ...invoice, documentId: invoice.documentId });
		const bytes = await bytesOf(url).catch(() => {
			throw new MockApiError('offline', this.#t('error.ws.offline'));
		});
		return new File([new Uint8Array(bytes)], `${invoice.number}.pdf`, { type: 'application/pdf' });
	}

	async save(invoice: Pick<Invoice, 'id' | 'number' | 'documentId'>) {
		this.#files.save(await this.pdf(invoice), `${invoice.number}.pdf`);
	}
}
