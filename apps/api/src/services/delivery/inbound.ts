import type { InboundSource } from '../ports/inbound.ts';

/** Larger messages are not filed; their senders use a file transfer instead. */
export const maxMessageBytes = 10 * 1024 * 1024;
/** A message that failed this often is left in the mailbox and no longer read, so it cannot hold up newer mail. */
const maxAttempts = 5;

/** Acknowledge successful deliveries and leave failing ones in the mailbox for retry. */
export class InboundMail {
	/** Retry history expires after a week so manually removed messages do not stay parked in memory. */
	readonly #failures = new Map<string, { attempts: number; lastFailure: number }>();

	readonly #source: InboundSource;
	readonly #consume: (id: string, raw: Buffer) => Promise<void>;
	readonly #now: () => Date;
	constructor(source: InboundSource, consume: (id: string, raw: Buffer) => Promise<void>, now: () => Date) {
		this.#source = source;
		this.#consume = consume;
		this.#now = now;
	}
	/**
	 * Handles up to 50 messages; returns how many succeeded. A failing message is logged and retried on later polls;
	 * after a few failures it stays in the mailbox unread (for a person to look at) so newer mail keeps flowing.
	 * Too large messages are logged and removed.
	 */
	async poll(): Promise<number> {
		const now = this.#now().getTime();
		const skip = new Set<string>();
		for (const [id, failure] of this.#failures) {
			if (now - failure.lastFailure >= 7 * 86_400_000) this.#failures.delete(id);
			else if (failure.attempts >= maxAttempts) skip.add(id);
		}
		const batch = await this.#source.batch(50, skip, maxMessageBytes);
		let handled = 0;
		try {
			for (const message of batch.messages) {
				try {
					const raw = await message.read();
					if (raw && raw.length <= maxMessageBytes) await this.#consume(message.id, raw);
					else console.warn(JSON.stringify({ event: 'mail.inbound_too_large', bytes: message.size }));
					await batch.remove(message.id);
					this.#failures.delete(message.id);
					handled++;
				} catch (error) {
					const attempts = (this.#failures.get(message.id)?.attempts ?? 0) + 1;
					this.#failures.delete(message.id);
					if (this.#failures.size >= 10_000) {
						const oldest = this.#failures.keys().next();
						if (!oldest.done) this.#failures.delete(oldest.value);
					}
					this.#failures.set(message.id, { attempts, lastFailure: now });
					console.error(
						JSON.stringify({
							event: attempts >= maxAttempts ? 'mail.inbound_message_parked' : 'mail.inbound_message_failed',
							errorType: (error as Error)?.name ?? 'Error',
							attempts,
						}),
					);
				}
			}
			return handled;
		} finally {
			await batch.close();
		}
	}
}
