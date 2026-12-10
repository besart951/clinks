import type { Db } from '@clinks/db/client';
import { sql } from 'kysely';
import { hashSecret } from '../crypto.ts';
import type { RateLimit } from '../rate-limit.ts';

/**
 * Fixed-window counters in Postgres (`auth.rate_limits`), so several API instances count together and a restart
 * lifts no block. One statement per attempt: it opens the window, or counts within it, and says how many there were.
 * Give it connections of its own: attempts are counted while the request may hold a transaction on the main pool.
 */
export class PostgresRateLimiter implements RateLimit {
	readonly #db: Db;
	readonly #now: () => Date;

	constructor(db: Db, now: () => Date = () => new Date()) {
		this.#db = db;
		this.#now = now;
	}

	async attempt(key: string, limit: number, windowMs: number): Promise<boolean> {
		const now = this.#now();
		const resetAt = new Date(now.getTime() + windowMs);
		const { rows } = await sql<{ count: number }>`
			INSERT INTO auth.rate_limits AS counted (key, count, reset_at)
			VALUES (${hashSecret(key)}, 1, ${resetAt})
			ON CONFLICT (key) DO UPDATE SET
				count = CASE WHEN counted.reset_at <= ${now} THEN 1 ELSE LEAST(counted.count, ${limit}) + 1 END,
				reset_at = CASE WHEN counted.reset_at <= ${now} THEN ${resetAt} ELSE counted.reset_at END
			RETURNING count
		`.execute(this.#db);
		return rows[0].count <= limit;
	}
}

/** Windows that have run out; a later attempt would restart them anyway. */
export async function pruneRateLimits(db: Db, now: Date): Promise<number> {
	const pruned = await db.deleteFrom('auth.rateLimits').where('resetAt', '<=', now).executeTakeFirst();
	return Number(pruned.numDeletedRows);
}
