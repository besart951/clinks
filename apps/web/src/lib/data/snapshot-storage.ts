import { emptySnapshot, tableNames, type Snapshot } from './snapshot.ts';

export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

export interface SnapshotStore {
	read(): Snapshot | null;
	write(snapshot: Snapshot): void;
	clear(): void;
}

/** Only known tables are loaded. A snapshot from a previous version can lack newer tables. */
export function snapshotStorage(storage: StorageLike | null, key: string): SnapshotStore {
	return {
		read() {
			const raw = storage?.getItem(key);
			if (!raw) return null;
			try {
				const parsed = JSON.parse(raw) as Partial<Snapshot>;
				const snapshot = emptySnapshot();
				for (const name of tableNames)
					if (Array.isArray(parsed[name])) (snapshot as { [key: string]: unknown })[name] = parsed[name];
				return snapshot;
			} catch {
				return null;
			}
		},
		write(snapshot) {
			storage?.setItem(key, JSON.stringify(snapshot));
		},
		clear() {
			storage?.removeItem(key);
		},
	};
}
