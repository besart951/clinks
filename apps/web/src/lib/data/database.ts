import type { TableChanges } from './table-changes.ts';
import { ApiError } from './api-error.ts';
import type { TenantId } from '@clinks/domain/ids';
import type { RecordMeta } from '@clinks/domain/records';
import { emptySnapshot, tableNames, type Tables, type TableName, type Snapshot } from './snapshot.ts';
import { snapshotStorage, type SnapshotStore, type StorageLike } from './snapshot-storage.ts';
export { emptySnapshot, tableNames } from './snapshot.ts';
export type * from './snapshot.ts';
export type { StorageLike } from './snapshot-storage.ts';

export interface CacheOptions {
	storage: StorageLike | null;
	seed: () => Snapshot;
	localize: (key: string) => string;
}
const storageKey = 'clinks.workspace.database.v2';

/** What a request goes through before it runs: the demo's simulated network, or the refusal of local writes. */
type RequestScope = 'workspace' | 'recipient';
type RequestGate = <T>(changed: readonly TableName[], proceed: () => T, scope: RequestScope) => Promise<T>;

/**
 * Local snapshot and table-change subscriptions. The connected workspace caches its authenticated account here.
 */
export class WorkspaceCache implements TableChanges {
	#data: Snapshot;
	readonly #options: CacheOptions;
	readonly #store: SnapshotStore;
	readonly #gate: RequestGate;
	#listeners = new Set<(table: TableName) => void>();
	#pending = 0;
	#pendingListeners = new Set<(pending: number) => void>();

	constructor(options: CacheOptions, key = storageKey, gate?: RequestGate) {
		this.#store = snapshotStorage(options.storage, key);
		this.#options = options;
		// The connected workspace only caches its account here: its writes go through the API.
		this.#gate =
			gate ??
			(async (changed, proceed) => {
				if (changed.length) throw new ApiError('validation', options.localize('error.ws.unavailable'));
				return proceed();
			});
		this.#data = this.#store.read() ?? options.seed();
		this.#store.write(this.#data);
	}

	get pending() {
		return this.#pending;
	}

	/** A link authorizes a recipient independently of the open workspace. Both share one atomic store. */
	readonly recipient: TableRequest = {
		table: (name) => this.table(name),
		request: (operation, changed, persistRelated) => this.#run('recipient', operation, changed, persistRelated),
	};

	request<T>(operation: () => T, changed?: readonly TableName[], persistRelated?: () => void): Promise<T> {
		return this.#run('workspace', operation, changed, persistRelated);
	}
	/** Reads and writes inside `operation` are synchronous and atomic. */
	async #run<T>(
		scope: RequestScope,
		operation: () => T,
		changed: readonly TableName[] = [],
		persistRelated?: () => void,
	): Promise<T> {
		this.#setPending(this.#pending + 1);
		try {
			return await this.#gate(
				changed,
				() => {
					if (!changed.length) return structuredClone(operation());
					// Capture both nested mutations and returned rows before making anything observable.
					const before = structuredClone(this.#pick(changed));
					let result: T;
					try {
						result = structuredClone(operation());
					} catch (error) {
						Object.assign(this.#data, before);
						throw error;
					}
					this.#commit(changed, before, persistRelated);
					return result;
				},
				scope,
			);
		} finally {
			this.#setPending(this.#pending - 1);
		}
	}

	table<Name extends TableName>(name: Name): Tables[Name][] {
		return this.#data[name];
	}

	replace<Name extends TableName>(name: Name, rows: Tables[Name][]) {
		(this.#data as { [table: string]: unknown })[name] = rows;
	}

	/**
	 * Takes rows a real backend owns (the signed-in account, its tenants and roles) and replaces local rows
	 * with the same id, for the account settings and session snapshot.
	 */
	merge(rows: Partial<Snapshot>) {
		const changed = Object.keys(rows) as TableName[];
		const before = this.#pick(changed);
		for (const name of changed) {
			const incoming = rows[name] as { id: string }[];
			const ids = new Set(incoming.map((row) => row.id));
			const kept = (this.#data[name] as { id: string }[]).filter((row) => !ids.has(row.id));
			(this.#data as { [table: string]: unknown })[name] = [...kept, ...incoming];
		}
		this.#commit(changed, before);
	}

	removeImported(tenantId: TenantId, imported: ReadonlyMap<TableName, Set<string>>) {
		const tables = [...imported.keys()];
		const before = this.#pick(tables);
		for (const [table, ids] of imported) {
			const rows = this.#data[table].filter(
				(row) => !('tenantId' in row && row.tenantId === tenantId && ids.has(row.id)),
			);
			this.replace(table, rows);
		}
		this.#commit(tables, before);
	}

	/** Tells screens that a table changed elsewhere (e.g. in the synced local database). */
	touch(table: TableName) {
		this.#emit(table);
	}

	on(listener: (table: TableName) => void): () => void {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	}

	onPending(listener: (pending: number) => void): () => void {
		this.#pendingListeners.add(listener);
		return () => this.#pendingListeners.delete(listener);
	}

	/** Replace a complete account in one write, including memberships no longer present on the server. */
	replaceSnapshot(rows: Partial<Snapshot>) {
		const before = this.#data;
		this.#data = { ...emptySnapshot(), ...rows };
		const changed = tableNames.filter((name) => before[name].length > 0 || rows[name] !== undefined);
		this.#commit(changed, before);
	}

	reset() {
		const before = this.#data;
		this.#data = this.#options.seed();
		this.#commit(tableNames, before);
	}

	clear() {
		this.#data = emptySnapshot();
		this.#store.clear();
	}

	export(): Snapshot {
		return structuredClone(this.#data);
	}

	#pick(names: readonly TableName[]) {
		return Object.fromEntries(names.map((name) => [name, this.#data[name]])) as Partial<Snapshot>;
	}

	#commit(changed: readonly TableName[], before: Partial<Snapshot>, persistRelated?: () => void) {
		let persisted = false;
		try {
			this.#store.write(this.#data);
			persisted = true;
			persistRelated?.();
		} catch {
			Object.assign(this.#data, before);
			if (persisted) this.#store.write(this.#data);
			throw new ApiError('storage_full', this.#options.localize('error.ws.storage_full'));
		}
		for (const name of changed) this.#emit(name);
	}

	#emit(name: TableName) {
		for (const listener of this.#listeners) listener(name);
	}

	#setPending(value: number) {
		this.#pending = value;
		for (const listener of this.#pendingListeners) listener(value);
	}
}
export function stamp<T extends RecordMeta>(
	record: Omit<T, 'revision' | 'createdAt' | 'updatedAt'>,
	now = new Date(),
): T {
	const time = now.toISOString();
	return { ...record, revision: 1, createdAt: time, updatedAt: time } as T;
}

export function readWorkspace(storage: StorageLike | null): TableReader {
	const snapshot: Snapshot = snapshotStorage(storage, storageKey).read() ?? emptySnapshot();
	return { table: (name) => snapshot[name] };
}

export type TableReader = Pick<WorkspaceCache, 'table'>;
export type TableRequest = Pick<WorkspaceCache, 'table' | 'request'>;
export type TableEditor = Pick<WorkspaceCache, 'table' | 'replace'>;
export type TableTransaction = Pick<WorkspaceCache, 'table' | 'replace' | 'request'>;
