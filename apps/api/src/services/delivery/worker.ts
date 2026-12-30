export type DeliveryJob = { outboxId: string; tenantId: string };

export interface DeliveryQueue {
	claim(batch: number): Promise<DeliveryJob[]>;
	deliver(job: DeliveryJob): Promise<void>;
}

export interface MailWorkerOptions {
	/** Mails claimed per round. */
	batch?: number;
	/** At most this many mails a second, across workspaces (`MAIL_RATE_PER_SECOND`). */
	ratePerSecond?: number;
}

/** Coordinates queue polls and paces delivery starts across rounds and tenants. */
export class MailWorker {
	readonly #queue: DeliveryQueue;
	readonly #batch: number;
	readonly #gap: number;
	#nextStart = 0;
	#running: Promise<number> | null = null;

	constructor(queue: DeliveryQueue, options: MailWorkerOptions = {}) {
		this.#queue = queue;
		this.#batch = options.batch ?? 20;
		this.#gap = 1000 / (options.ratePerSecond ?? 5);
	}

	/** Sends one round of due mails; returns how many were handled. One round at a time per worker. */
	runOnce(): Promise<number> {
		this.#running ??= this.#round().finally(() => (this.#running = null));
		return this.#running;
	}

	/** Until nothing is due any more: for tests and for a graceful shutdown. */
	async drain() {
		while ((await this.runOnce()) > 0);
	}

	async #round() {
		const claimed = await this.#queue.claim(this.#batch);
		for (const job of claimed) {
			const wait = this.#nextStart - performance.now();
			if (wait > 0) await new Promise((resolve) => setTimeout(resolve, Math.ceil(wait)));
			this.#nextStart = performance.now() + this.#gap;
			try {
				await this.#queue.deliver(job);
			} catch (error) {
				logFailure(error);
			}
		}
		return claimed.length;
	}
}
function logFailure(error: unknown) {
	console.error(
		JSON.stringify({ event: 'mail.worker_failed', errorType: error instanceof Error ? error.name : 'Error' }),
	);
}
