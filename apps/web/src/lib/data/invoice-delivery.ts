import type { InvoiceLinkDetails, InvoiceLinkFile, InvoiceSendInput } from '@clinks/contracts/finance';
import type { InvoiceId, InvoiceSendId } from '@clinks/domain/ids';
import type { InvoiceSend } from '@clinks/domain/types';
import type { ApiClient } from './api-client.ts';
import { bytesOf } from './data-url.ts';
import { MockApiError } from './database.ts';
import type { FileStore } from '../platform/types.ts';

/** The calls behind sending invoices: `remoteInvoiceSends` on the API, `MockInvoiceSends` in the demo. */
export interface InvoiceSendsPort {
	send(invoiceId: InvoiceId, input: InvoiceSendInput): Promise<InvoiceSend>;
	remind(invoiceId: InvoiceId, input: InvoiceSendInput): Promise<InvoiceSend>;
	list(invoiceId: InvoiceId): Promise<InvoiceSend[]>;
	/** The link the recipient would get; only the demo shows it, as no mail leaves the browser. */
	demoLink(sendId: InvoiceSendId): string | null;
	linkDetails(token: string): Promise<InvoiceLinkDetails>;
	open(token: string, postcode: string): Promise<InvoiceLinkFile>;
}

export function remoteInvoiceSends(client: ApiClient): InvoiceSendsPort {
	const link = (token: string) => `/invoice-links/${encodeURIComponent(token)}`;
	return {
		send: (invoiceId, input) => client.request('POST', `/finance/invoices/${invoiceId}/send`, input),
		// The server renders and archives the reminder's PDF.
		remind: (invoiceId, input) => client.request('POST', `/finance/invoices/${invoiceId}/remind`, input),
		list: (invoiceId) => client.request('GET', `/finance/invoices/${invoiceId}/sends`),
		demoLink: () => null,
		linkDetails: (token) => client.request('GET', link(token)),
		open: (token, postcode) => client.request('POST', link(token), { postcode }),
	};
}

/** Sending invoices by e-mail and the recipient's secure link, whichever backend answers. */
export class InvoiceDelivery {
	readonly #port: InvoiceSendsPort;
	readonly #files: FileStore;
	readonly #t: (key: string) => string;
	constructor(port: InvoiceSendsPort, files: FileStore, t: (key: string) => string) {
		this.#port = port;
		this.#files = files;
		this.#t = t;
	}

	send(invoiceId: InvoiceId, input: InvoiceSendInput): Promise<InvoiceSend> {
		return this.#port.send(invoiceId, input);
	}

	/** Sends the next reminder level. */
	remind(invoiceId: InvoiceId, input: InvoiceSendInput): Promise<InvoiceSend> {
		return this.#port.remind(invoiceId, input);
	}

	sends(invoiceId: InvoiceId): Promise<InvoiceSend[]> {
		return this.#port.list(invoiceId);
	}

	demoLink(send: InvoiceSend): string | null {
		return this.#port.demoLink(send.id);
	}

	linkDetails(token: string): Promise<InvoiceLinkDetails> {
		return this.#port.linkDetails(token);
	}

	/** Opens the file behind a secure link with the postcode and saves it on the device. */
	async open(token: string, postcode: string) {
		const file = await this.#port.open(token, postcode);
		const bytes = await bytesOf(file.url).catch(() => {
			throw new MockApiError('offline', this.#t('error.ws.offline'));
		});
		this.#files.save(new File([new Uint8Array(bytes)], file.name, { type: 'application/pdf' }), file.name);
		return file.name;
	}
}
