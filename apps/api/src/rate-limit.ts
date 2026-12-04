import { createHmac, randomBytes } from 'node:crypto';
import { rateLimited } from './errors.ts';

export const defaultLimitWindow = 15 * 60_000;

/**
 * Fixed-window counters in memory. Enough for one API instance; with several instances behind the
 * proxy the same interface moves to Postgres or Redis.
 */
type Window = { count: number; resetAt: number };

export class RateLimiter {
	readonly #windows = new Map<string, Window>();
	readonly #now: () => number;
	readonly #capacity: number;
	#cursor = this.#windows.entries();
	readonly #salt = randomBytes(16);
	readonly #overflow = new Array<{ key: string; window: Window } | undefined>(1024);

	constructor(now: () => number = Date.now, capacity = 10_000) {
		this.#capacity = capacity;
		this.#now = now;
	}

	/** Counts one attempt; false once `limit` attempts happened within `windowMs`. */
	attempt(key: string, limit: number, windowMs: number): boolean {
		const now = this.#now();
		let window = this.#windows.get(key);
		if (!window) {
			const slot = this.#slot(key);
			const bucket = this.#overflow[slot];
			if (bucket?.key === key && bucket.window.resetAt > now) window = bucket.window;
			else {
				if (this.#windows.size >= this.#capacity) this.#reclaim(now);
				window = { count: 0, resetAt: now + windowMs };
				if (this.#windows.size < this.#capacity) this.#windows.set(key, window);
				else {
					// Never replace a live counter. A collision affects only this overflow slot.
					if (bucket && bucket.window.resetAt > now) return false;
					this.#overflow[slot] = { key, window };
				}
			}
		}
		if (window.resetAt <= now) {
			window.count = 0;
			window.resetAt = now + windowMs;
		}
		if (window.count >= limit) return false;
		window.count++;
		return true;
	}

	reset(key: string) {
		this.#windows.delete(key);
		const slot = this.#slot(key);
		if (this.#overflow[slot]?.key === key) this.#overflow[slot] = undefined;
	}

	#slot(key: string) {
		return createHmac('sha256', this.#salt).update(key).digest().readUInt32LE() % this.#overflow.length;
	}

	#reclaim(now: number) {
		for (let i = 0; i < 8; i++) {
			const entry = this.#cursor.next();
			if (entry.done) {
				this.#cursor = this.#windows.entries();
				break;
			}
			if (entry.value[1].resetAt <= now) {
				this.#windows.delete(entry.value[0]);
				break;
			}
		}
	}
}

export function enforceRateLimit(
	limiter: RateLimiter,
	key: string,
	limit: number,
	windowMs = defaultLimitWindow,
): void {
	if (!limiter.attempt(key, limit, windowMs)) throw rateLimited();
}
