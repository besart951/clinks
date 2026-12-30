import type { StorageLike } from '../data/database.ts';
import { mockDatabase } from './database.ts';
import { createSeed } from './seed.ts';

/** Public links have no signed-in session and use the shared demo data. */
export function publicDatabase(storage: StorageLike | null, localize: (key: string) => string) {
	return mockDatabase({
		seed: createSeed,
		storage,
		localize,
		conditions: () => ({ minLatency: 0, maxLatency: 0, offline: false, failureRate: 0 }),
	});
}
