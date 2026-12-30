import type { StorageLike } from '../data/database.ts';
import { ApiError } from '../data/api-error.ts';

/** Restore previous values in reverse write order if any change exceeds available storage. */
export function commitRecords(storage: StorageLike, changes: ReadonlyMap<string, string | null>) {
	function apply(key: string, value: string | null) {
		if (value === null) storage.removeItem(key);
		else storage.setItem(key, value);
	}
	const committed: { key: string; prior: string | null }[] = [];
	try {
		for (const [key, value] of changes) {
			const prior = storage.getItem(key);
			if (prior === value) continue;
			apply(key, value);
			committed.push({ key, prior });
		}
	} catch (error) {
		for (const { key, prior } of committed.reverse()) apply(key, prior);
		throw error;
	}
}

/** Related demo records must succeed together. A null value removes a key. */
export interface DemoRecords {
	read<T>(key: string, fallback: T): T;
	commit(...values: [string, object | string | null][]): void;
}
export function demoRecordStore(storage: StorageLike | null, t: (key: string) => string): DemoRecords {
	const unavailable = () => new ApiError('storage_full', t('error.ws.storage_full'));
	return {
		read<T>(key: string, fallback: T) {
			const raw = storage?.getItem(key);
			if (!raw) return fallback;
			try {
				return JSON.parse(raw) as T;
			} catch {
				throw new ApiError('internal', t('error.internal'));
			}
		},
		commit(...values) {
			if (!storage) throw unavailable();
			const pending = new Map(values.map(([key, value]) => [key, value === null ? null : JSON.stringify(value)]));
			try {
				commitRecords(storage, pending);
			} catch {
				throw unavailable();
			}
		},
	};
}
