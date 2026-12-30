import type { Mailer, MailMessage } from '../../src/services/ports/mail.ts';
import type { InboundBatch, InboundSource } from '../../src/services/ports/inbound.ts';

/** Keeps mails in memory, for tests. */
export class MemoryMailer implements Mailer {
	readonly sent: MailMessage[] = [];

	async send(message: MailMessage) {
		this.sent.push(message);
	}

	last(to: string): MailMessage {
		const message = this.sent.findLast((candidate) => candidate.to === to);
		if (!message) throw new Error(`no mail to ${to}`);
		return message;
	}
}
/** Tests: messages put in by hand. */
export class MemoryInbound implements InboundSource {
	readonly #messages = new Map<string, Buffer>();
	#next = 1;

	deliver(raw: Buffer | string) {
		this.#messages.set(String(this.#next++), Buffer.from(raw));
	}

	get size() {
		return this.#messages.size;
	}

	async batch(limit: number, skip: ReadonlySet<string>, maxBytes: number): Promise<InboundBatch> {
		return {
			messages: [...this.#messages]
				.filter(([id]) => !skip.has(id))
				.slice(0, limit)
				.map(([id, raw]) => ({ id, size: raw.length, read: async () => (raw.length > maxBytes ? null : raw) })),
			remove: async (id) => void this.#messages.delete(id),
			close: async () => {},
		};
	}
}
