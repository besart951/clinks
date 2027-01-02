/** How a value is stored: Postgres type on the server, SQLite type on the client. */
export type ColumnType = 'text' | 'uuid' | 'integer' | 'real' | 'boolean' | 'json' | 'timestamp' | 'date';

export interface Column {
	/** snake_case name in Postgres and SQLite. */
	readonly column: string;
	/** camelCase name in the domain type. */
	readonly field: string;
	readonly type: ColumnType;
	readonly nullable?: boolean;
	/** Optional `?` domain field: stripped when `null` in SQLite; non-optional `| null` fields keep `null`. */
	readonly optional?: boolean;
	/** Another synced table this column points to; the API checks the target is in the same tenant. */
	readonly references?:
		| 'parties'
		| 'party_employments'
		| 'appointments'
		| 'folders'
		| 'documents'
		| 'invoices'
		| 'users'
		| 'contact_label_groups'
		| 'wounds';
	/** Set by the server only: synced down, but a client's value is ignored on upload. */
	readonly serverSet?: boolean;
}

export interface SyncedTable {
	readonly columns: readonly Column[];
	/** Permissions (from @clinks/domain) needed to read and to write the table. */
	readonly read: string | null;
	readonly write: string | null;
	/** The audit target kind for writes. */
	readonly audit: string | null;
}

export const text = (column: string, field: string, nullable = false, optional = false): Column => ({
	column,
	field,
	type: 'text',
	nullable,
	optional,
});

/** Columns every synced table has, set by the server. */
export const serverColumns = [
	{ column: 'tenant_id', field: 'tenantId', type: 'uuid' },
	{ column: 'revision', field: 'revision', type: 'integer' },
	{ column: 'created_at', field: 'createdAt', type: 'timestamp' },
	{ column: 'updated_at', field: 'updatedAt', type: 'timestamp' },
] as const satisfies readonly Column[];
