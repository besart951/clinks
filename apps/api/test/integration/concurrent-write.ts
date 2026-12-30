import assert from 'node:assert/strict';
import type { Db } from '@clinks/db/client';
import type { Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { vi } from 'vitest';

/** Hold the competing change until the upload reaches the lock. A missed lock
 * returns the premature result so the caller can assert the real outcome. */
export async function duringChange<T>(
	db: Db,
	change: (tx: Tx) => Promise<unknown>,
	upload: () => Promise<T>,
	whileWaiting?: (tx: Tx) => Promise<unknown>,
) {
	const { result } = await db.transaction().execute(async (tx) => {
		await change(tx);
		let finished = false;
		const result = upload().finally(() => {
			finished = true;
		});
		await vi.waitFor(
			async () => {
				if (finished) return;
				const { rows } = await sql<{ waiting: boolean }>`select exists(
          select from pg_locks where not granted and pg_backend_pid() = any(pg_blocking_pids(pid))
        ) as waiting`.execute(tx);
				assert.ok(rows[0].waiting);
			},
			{ timeout: 5000, interval: 20 },
		);
		if (!finished) await whileWaiting?.(tx);
		return { result };
	});
	return result;
}
