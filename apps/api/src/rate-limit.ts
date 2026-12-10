import { createHmac, randomBytes } from 'node:crypto';
import { rateLimited } from './errors.ts';

export const defaultLimitWindow = 15 * 60_000;

/** Counts attempts per key in fixed windows. The API uses `PostgresRateLimiter`, so every instance counts together. */
export interface RateLimit {
	/** Counts one attempt; false once `limit` attempts happened within `windowMs`. */
	attempt(key: string, limit: number, windowMs: number): boolean | Promise<boolean>;
}

type Window = { count: number; resetAt: number };

/** Fixed-window counters in memory: for tests and tools that run as one process. */
export class RateLimiter implements RateLimit {
	readonly #windows = new Map<string, Window>();
	readonly #now: () => number;
	readonly #capacity: number;
	#cursor = this.#windows.entries();
	readonly #salt = randomBytes(16);
	// Only the endpoint prefix and its configured limits identify a policy, never the caller.
	readonly #overflow = new Map<string, (Window | undefined)[]>();

	constructor(now: () => number = Date.now, capacity = 10_000) {
		this.#capacity = capacity;
		this.#now = now;
	}

	attempt(key: string, limit: number, windowMs: number): boolean {
		const now = this.#now();
		let window = this.#windows.get(key);
		if (!window) {
			// Production keys begin with a fixed endpoint name, followed by ":" and the subject.
			const separator = key.indexOf(':');
			const policy = `${key.slice(0, Math.max(separator, 0))}:${limit}:${windowMs}`;
			let buckets = this.#overflow.get(policy);
			const slot = buckets || this.#windows.size >= this.#capacity ? this.#slot(key) : 0;
			const shared = buckets?.[slot];
			if (shared && shared.resetAt > now) {
				if (shared.count >= limit) return false;
				shared.count++;
				// Keep all accepted attempts for their entire window, including late arrivals.
				shared.resetAt = now + windowMs;
				return true;
			}
			if (this.#windows.size >= this.#capacity) this.#reclaim(now);
			window = { count: 0, resetAt: now + windowMs };
			if (this.#windows.size < this.#capacity) this.#windows.set(key, window);
			else {
				if (!buckets) {
					buckets = new Array<Window | undefined>(1024);
					this.#overflow.set(policy, buckets);
				}
				buckets[slot] = window;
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
		// A shared overflow counter may still cover other subjects.
	}

	#slot(key: string) {
		return createHmac('sha256', this.#salt).update(key).digest().readUInt32LE() % 1024;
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

export async function enforceRateLimit(
	limiter: RateLimit,
	key: string,
	limit: number,
	windowMs = defaultLimitWindow,
): Promise<void> {
	if (!(await limiter.attempt(key, limit, windowMs))) throw rateLimited();
}
