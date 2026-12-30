import { DatabaseSync } from 'node:sqlite';
import { clientTables } from '@clinks/sync-schema/client-schema';
import { type LocalTableName } from '@clinks/sync-schema/tables';
import { onTestFinished } from 'vitest';
import type { SyncDatabase, SqlWriter, SqlValue } from '../../src/lib/sync/store.ts';

/** Exercises the repository's actual SQLite statements and transaction rollback, including delayed commits. */
export function syncedStore(tables: readonly LocalTableName[] = ['tasks']) {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	for (const table of tables) {
		const projection = clientTables.find((definition) => definition.name === table);
		if (!projection) throw new Error('Not a local table: ' + table);
		const fields = projection.columns.map((field) => field.name + ' ' + field.type);
		db.exec('CREATE TABLE ' + projection.name + ' (id TEXT PRIMARY KEY, ' + fields.join(', ') + ')');
	}
	const tx: SqlWriter = {
		async getAll<T>(sql: string, params: SqlValue[] = []) {
			return db.prepare(sql).all(...params) as T[];
		},
		async getOptional<T>(sql: string, params: SqlValue[] = []) {
			return (db.prepare(sql).get(...params) ?? null) as T | null;
		},
		async execute(sql: string, params: SqlValue[] = []) {
			db.prepare(sql).run(...params);
			afterExecute?.();
		},
	};
	let afterExecute: (() => void) | undefined;
	const store: SyncDatabase = {
		async readTransaction(fn) {
			return fn(tx);
		},
		async writeTransaction(fn) {
			db.exec('BEGIN');
			try {
				const result = await fn(tx);
				db.exec('COMMIT');
				return result;
			} catch (error) {
				db.exec('ROLLBACK');
				throw error;
			}
		},
	};
	return {
		database: async () => store,
		onExecute(fn: () => void) {
			afterExecute = fn;
		},
	};
}
