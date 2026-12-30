import type { MailSendCancelInput, MailSendInput, MailSendResult, OwnSenderView } from '@clinks/contracts/mail';
import type { ApiRequests } from '../http.ts';

/** «Senden» in the mail module and the senders to choose from, on the API. */
export class RemoteMailOutgoing implements MailOutgoingService {
	readonly #client: ApiRequests;
	constructor(client: ApiRequests) {
		this.#client = client;
	}

	senders(): Promise<OwnSenderView[]> {
		return this.#client.request<OwnSenderView[]>('GET', '/mail/my-senders');
	}

	send(input: MailSendInput): Promise<MailSendResult> {
		return this.#client.request<MailSendResult>('POST', '/mail/send', input);
	}

	/** «Undo send» while the mails still wait in the queue. */
	cancel(input: MailSendCancelInput): Promise<{ cancelled: number }> {
		return this.#client.request<{ cancelled: number }>('POST', '/mail/send/cancel', input);
	}
}

/** The screens' view of it: `RemoteMailOutgoing` on the API, `MockMailOutgoing` in the demo. */
export interface MailOutgoingService {
	senders(): Promise<OwnSenderView[]>;
	send(input: MailSendInput): Promise<MailSendResult>;
	cancel(input: MailSendCancelInput): Promise<{ cancelled: number }>;
}
