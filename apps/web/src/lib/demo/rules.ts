import type { SyncedTableName } from '@clinks/sync-schema/tables';
import type { TableName } from '../data/database.ts';
import type { ApiError } from '../data/api-error.ts';
import type { TableRow } from '../data/workspace-tables.ts';

/** What the demo enforces for one table, as the server's checks and triggers would. */
export interface DemoRules<Name extends SyncedTableName> {
	touches?: readonly TableName[];
	removeTouches?: readonly TableName[];
	label?: (row: TableRow<Name>) => string;
	/** What the RLS policy hides beyond the table's read permission. */
	visible?: (row: TableRow<Name>) => boolean;
	allows?: (row: TableRow<Name>) => boolean;
	/** The error a removal is refused with. */
	keeps?: (row: TableRow<Name>) => ApiError | null;
	check?: (before: TableRow<Name> | null, after: TableRow<Name>, fields: readonly string[]) => void;
	/** Runs inside the write, like a trigger on the server. */
	after?: (before: TableRow<Name> | null, after: TableRow<Name> | null) => void;
}

export type DemoRuleMap = { [Name in SyncedTableName]?: DemoRules<Name> };
