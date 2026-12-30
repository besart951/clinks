import type { TableName } from './snapshot.ts';

/** Observe invalidations without granting access to the underlying records. */
export interface TableChanges {
	on(listener: (table: TableName) => void): () => void;
}
