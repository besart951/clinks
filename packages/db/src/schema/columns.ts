import type { ColumnType, Generated } from 'kysely';

/** Set by the database on insert, so optional when writing. */
export type Defaulted<T> = ColumnType<T, T | undefined, T>;
export type Timestamp = ColumnType<Date, Date | string | undefined, Date | string>;

export interface SyncedRow {
	id: string;
	tenantId: string;
	revision: Generated<number>;
	createdAt: Timestamp;
	updatedAt: Timestamp;
}

// The pg driver expects JSON arrays as serialized JSON on writes.
type JsonInput<T> = T extends readonly unknown[] ? string : string | T;
export type Json<T, Optional = never> = ColumnType<T, JsonInput<T> | Optional, JsonInput<T>>;
