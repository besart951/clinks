import type { MediaSession } from '../../data/media/playback.ts';

/** Only one renewal may run. Expiry also stops an outstanding renewal and releases the video buffer. */
export class PlaybackLease {
	readonly #controller = new AbortController();
	#renewal?: ReturnType<typeof setTimeout>;
	#expiry?: ReturnType<typeof setTimeout>;
	#renewing = false;
	#session?: MediaSession;
	#expires = 0;

	constructor(
		private readonly extend: (session: MediaSession, signal: AbortSignal) => Promise<number>,
		private readonly unavailable: () => void,
		private readonly now: () => number = Date.now,
	) {}

	get signal() {
		return this.#controller.signal;
	}

	#schedule(expires: number) {
		this.#clear();
		this.#expires = expires;
		const remaining = expires - this.now();
		if (!Number.isFinite(remaining) || remaining <= 0) {
			this.fail();
			return;
		}
		this.#expiry = setTimeout(() => this.fail(), remaining);
		if (remaining > 15000) this.#renewal = setTimeout(() => void this.renew(), remaining - 7000);
	}

	start(session: MediaSession) {
		if (this.signal.aborted) return;
		this.#session = session;
		this.#schedule(session.expires);
	}

	async renew() {
		if (!this.#session || this.#renewing || this.signal.aborted) return;
		if (this.now() >= this.#expires) return this.fail();
		this.#renewing = true;
		try {
			const expires = await this.extend(this.#session, this.signal);
			if (!this.signal.aborted) this.#schedule(expires);
		} catch {
			this.fail();
		} finally {
			this.#renewing = false;
		}
	}

	#clear() {
		clearTimeout(this.#renewal);
		clearTimeout(this.#expiry);
	}

	fail() {
		if (this.signal.aborted) return;
		this.unavailable();
		this.close();
	}

	close() {
		this.#clear();
		this.#controller.abort();
		this.#session = undefined;
	}
}
