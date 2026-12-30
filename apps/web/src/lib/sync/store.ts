import type { Permission } from '@clinks/domain/modules';
import { recordToRow, type SqliteRow } from '@clinks/sync-schema/mapping';
import type { SyncedTableName } from '@clinks/sync-schema/tables';
import type { AccessRequirement } from '../data/record-policy.ts';
import { repositoryScope, type RepositoryContext } from '../data/record-policy.ts';

export type SqlValue = SqliteRow[string];
export interface SqlReader {
	getAll<T>(query: string, params?: SqlValue[]): Promise<T[]>;
	getOptional<T>(query: string, params?: SqlValue[]): Promise<T | null>;
}
export interface SqlWriter extends SqlReader {
	execute(query: string, params?: SqlValue[]): Promise<unknown>;
}
export interface SyncDatabase {
	readTransaction<T>(run: (tx: SqlReader) => Promise<T>): Promise<T>;
	writeTransaction<T>(run: (tx: SqlWriter) => Promise<T>): Promise<T>;
}
export interface SyncStore {
	database(): Promise<SyncDatabase>;
}

export type ActiveScope = ReturnType<typeof repositoryScope>;

/** Throwing before commit rolls back local changes and the upload queue together. */
export async function scopedTransaction<T>(
	store: SyncStore,
	context: RepositoryContext,
	permission: AccessRequirement,
	run: (tx: SqlWriter, scope: ActiveScope) => Promise<T>,
): Promise<T> {
	const scope = repositoryScope(context, permission);
	const db = await store.database();
	return db.writeTransaction(async (tx) => {
		scope.check();
		const result = await run(tx, scope);
		scope.check();
		return result;
	});
}

/** Read every projection from one snapshot. Reject stale results even if the session changed during commit. */
export async function scopedRead<T>(
	store: ReadStore,
	context: RepositoryContext,
	permission: Permission | null,
	run: (tx: SqlReader, scope: ActiveScope) => Promise<T>,
): Promise<T> {
	const scope = repositoryScope(context, permission);
	const db = await store.database();
	const result = await db.readTransaction((tx) => {
		scope.check();
		return run(tx, scope);
	});
	scope.check();
	return result;
}

export interface ReadStore {
	database(): Promise<Pick<SyncDatabase, 'readTransaction'>>;
}

export async function insertRecord(tx: Pick<SqlWriter, 'execute'>, table: SyncedTableName, record: { id: string }) {
	const row = recordToRow(table, { ...record });
	const columns = ['id', ...Object.keys(row)];
	await tx.execute(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, [
		record.id,
		...Object.values(row),
	]);
}
