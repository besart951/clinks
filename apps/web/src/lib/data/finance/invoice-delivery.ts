import type { InvoiceLinkDetails, InvoiceLinkFile, InvoiceSendInput } from '@clinks/contracts/finance';
import type { InvoiceId, InvoiceSendId } from '@clinks/domain/ids';
import type { InvoiceSend } from '@clinks/domain/invoices';
import type { ApiRequests, RecipientRequests } from '../http.ts';
import { bytesOf } from '../data-url.ts';
import { ApiError } from '../api-error.ts';

/** The recipient knows only a link and billing postcode, without a workspace login. */
export interface InvoiceLinks {
	linkDetails(token: string): Promise<InvoiceLinkDetails>;
	open(token: string, postcode: string): Promise<InvoiceLinkFile>;
}

export interface InvoiceSender {
	send(invoiceId: InvoiceId, input: InvoiceSendInput): Promise<InvoiceSend>;
	remind(invoiceId: InvoiceId, input: InvoiceSendInput): Promise<InvoiceSend>;
	list(invoiceId: InvoiceId): Promise<InvoiceSend[]>;
	/** The link the recipient would get; only the demo shows it, as no mail leaves the browser. */
	demoLink(sendId: InvoiceSendId): string | null;
}

export type InvoiceSendsPort = InvoiceSender & InvoiceLinks;

export function remoteInvoiceSends(client: ApiRequests): InvoiceSender {
	return {
		send: (invoiceId, input) => client.request('POST', `/finance/invoices/${invoiceId}/send`, input),
		// The server renders and archives the reminder's PDF.
		remind: (invoiceId, input) => client.request('POST', `/finance/invoices/${invoiceId}/remind`, input),
		list: (invoiceId) => client.request('GET', `/finance/invoices/${invoiceId}/sends`),
		demoLink: () => null,
	};
}

export function remoteInvoiceLinks(recipient: RecipientRequests): InvoiceLinks {
	const link = (token: string) => `/invoice-links/${encodeURIComponent(token)}`;
	return {
		linkDetails: (token) => recipient.request('GET', link(token)),
		open: (token, postcode) => recipient.request('POST', link(token), { postcode }),
	};
}

/** Sending invoices by e-mail and the recipient's secure link, whichever backend answers. */
export class InvoiceDelivery {
	readonly #port: InvoiceSendsPort;

	readonly #t: (key: string) => string;
	constructor(port: InvoiceSendsPort, t: (key: string) => string) {
		this.#port = port;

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

	/** Every preview and download requires a separate, postcode-verified access. */
	async open(token: string, postcode: string) {
		const file = await this.#port.open(token, postcode);
		const bytes = await bytesOf(file.url).catch(() => {
			throw new ApiError('offline', this.#t('error.ws.offline'));
		});
		return new File([new Uint8Array(bytes)], file.name, { type: 'application/pdf' });
	}
}
