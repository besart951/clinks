import { sessionScope, type ScopedSource } from '../session-scope.ts';
import type { Invoice } from '@clinks/domain/invoices';
import type { ApiRequests } from '../http.ts';
import { bytesOf } from '../data-url.ts';
import { ApiError } from '../api-error.ts';
import type { FileStore } from '../../platform/types.ts';

/** Where the archived PDF/A of an issued invoice is read from: the API, or in the demo its document. */
export type InvoicePdfUrl = (invoice: Pick<Invoice, 'id' | 'documentId'> & { documentId: string }) => Promise<string>;

/** The API answers with a short-lived link; the finance right is enough. */
export function remoteInvoicePdfUrl(client: ApiRequests): InvoicePdfUrl {
	return async (invoice) => (await client.request<{ url: string }>('GET', `/finance/invoices/${invoice.id}/pdf`)).url;
}

/** The archived PDF/A of an issued invoice, as a file to show or save. */
export class InvoiceFiles {
	readonly #url: InvoicePdfUrl;
	readonly #files: Pick<FileStore, 'save'>;
	readonly #source: ScopedSource;
	constructor(url: InvoicePdfUrl, files: Pick<FileStore, 'save'>, source: ScopedSource) {
		this.#url = url;
		this.#files = files;
		this.#source = source;
	}

	async pdf(invoice: Pick<Invoice, 'id' | 'tenantId' | 'number' | 'documentId'>): Promise<File> {
		const scope = sessionScope(this.#source, invoice.tenantId);
		if (!invoice.documentId) throw new ApiError('not_found', this.#source.t('error.ws.not_found'));
		const url = await this.#url({ ...invoice, documentId: invoice.documentId });
		scope.check();
		const bytes = await bytesOf(url).catch(() => {
			throw new ApiError('offline', this.#source.t('error.ws.offline'));
		});
		scope.check();
		return new File([new Uint8Array(bytes)], `${invoice.number}.pdf`, { type: 'application/pdf' });
	}

	async save(invoice: Pick<Invoice, 'id' | 'tenantId' | 'number' | 'documentId'>) {
		const scope = sessionScope(this.#source, invoice.tenantId);
		const file = await this.pdf(invoice);
		scope.check();
		this.#files.save(file, `${invoice.number}.pdf`);
	}
}
