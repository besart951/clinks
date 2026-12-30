import type { SyncWriteRequest } from '@clinks/contracts/sync';
import type { Tx } from '@clinks/db/scope';
import { uploadToFields } from '@clinks/sync-schema/mapping';
import { syncedTables, type Column, type SyncedTableName } from '@clinks/sync-schema/tables';

export type Fields = { [field: string]: unknown };

export type LockedRow = { stored: Fields; revision: number };
export type ReadRow = () => Promise<LockedRow | null>;

/** Policies and persistence must see exactly the same version, including absence.
 * Defer taking the row lock until the policy has acquired its staff lock. */
export function lockOnce(tx: Tx, table: SyncedTableName, id: string): ReadRow {
	async function read() {
		const row = await tx.selectFrom(table).selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
		return row ? { stored: dbToFields(table, row), revision: row.revision } : null;
	}
	let pending: ReturnType<typeof read> | undefined;
	return () => (pending ??= read());
}

/** Project an incoming change for a policy. Unknown fields are rejected by the writer. */
export async function storedAndMerged(current: ReadRow, table: SyncedTableName, op: SyncWriteRequest['ops'][number]) {
	const stored = (await current())?.stored ?? null;
	const fields = op.op === 'DELETE' ? {} : uploadToFields(table, op.data ?? {}).fields;
	return { stored, fields, merged: { ...stored, ...fields } };
}

/** Kysely's camel-case plugin names columns by their snake_case name, e.g. `starts_at` → `startsAt`. */
function dbKey(column: Column): string {
	return column.column.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

export function dbToFields(table: SyncedTableName, row: Fields): Fields {
	const fields: Fields = {};
	for (const column of syncedTables[table].columns) {
		const value = row[dbKey(column)];
		if (value !== undefined || ('nullable' in column && column.nullable))
			fields[column.field] = value instanceof Date ? value.toISOString() : (value ?? null);
	}
	return fields;
}

export function fieldsToDb(table: SyncedTableName, fields: Fields): Fields {
	const values: Fields = {};
	for (const column of syncedTables[table].columns) {
		// Server-owned columns keep what the server set (or their default); an upload never writes them.
		if (!(column.field in fields) || ('serverSet' in column && column.serverSet)) continue;
		const value = fields[column.field];
		// pg would send a JS array as a Postgres array literal, not as JSON.
		values[dbKey(column)] =
			column.type === 'json' && value !== null && value !== undefined ? JSON.stringify(value) : value;
	}
	return values;
}
