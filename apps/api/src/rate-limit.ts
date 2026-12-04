import { rateLimited } from './errors.ts';

export const defaultLimitWindow = 15 * 60_000;

/**
 * Fixed-window counters in memory. Enough for one API instance; with several instances behind the
 * proxy the same interface moves to Postgres or Redis.
 */
export class RateLimiter {
	readonly #windows = new Map<string, { count: number; limit: number; resetAt: number }>();
	readonly #now: () => number;
	readonly #capacity: number;
	#nextSweep = 0;

	constructor(now: () => number = Date.now, capacity = 10_000) {
		this.#capacity = capacity;
		this.#now = now;
	}

	/** Counts one attempt; false once `limit` attempts happened within `windowMs`. */
	attempt(key: string, limit: number, windowMs: number): boolean {
		const now = this.#now();
		const window = this.#windows.get(key);
		if (!window || window.resetAt <= now) {
			if (!window && this.#windows.size >= this.#capacity) {
				if (now >= this.#nextSweep) this.#sweep(now);
				// Full: make room by forgetting the oldest counter that is not blocking anyone. Refusing every new
				// key would lock everybody out once someone floods the table; blocked keys are kept, so a flood
				// cannot lift a block either.
				if (this.#windows.size >= this.#capacity && !this.#evictOne()) return false;
			}
			this.#windows.set(key, { count: 1, limit, resetAt: now + windowMs });
			this.#nextSweep = Math.min(this.#nextSweep, now + windowMs);
			return true;
		}
		window.count += 1;
		return window.count <= limit;
	}

	reset(key: string) {
		this.#windows.delete(key);
	}

	#evictOne() {
		for (const [key, window] of this.#windows)
			if (window.count < window.limit) {
				this.#windows.delete(key);
				return true;
			}
		return false;
	}

	#sweep(now: number) {
		this.#nextSweep = Infinity;
		for (const [key, window] of this.#windows) {
			if (window.resetAt <= now) this.#windows.delete(key);
			else this.#nextSweep = Math.min(this.#nextSweep, window.resetAt);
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
