/** Fields the server owns on every record; clients never send them. */
export const serverFields = ['id', 'tenantId', 'revision', 'createdAt', 'updatedAt'] as const;
export type ServerFields = (typeof serverFields)[number];

export type Draft<T> = Omit<T, ServerFields>;
export type Patch<T> = Partial<Draft<T>>;

export interface VersionedRecord {
	id: string;
	revision: number;
}

export interface RecordReader<Row extends VersionedRecord> {
	list(where?: (row: Row) => boolean): Promise<Row[]>;
	get(id: Row['id']): Promise<Row>;
}

/** Writes are based on an explicit revision. A stale update or duplicate ID fails with a conflict. */
export interface RecordWriter<Row extends VersionedRecord, D = Draft<Row>, P = Patch<Row>> {
	/** `id` is given only for a record that shares its key with another one (a party's profile takes the party's). */
	create(draft: D, id?: Row['id']): Promise<Row>;
	update(id: Row['id'], revision: number, patch: P): Promise<Row>;
}

export interface RecordRemoval<Row extends VersionedRecord> {
	remove(id: Row['id']): Promise<void>;
	/** Undo never overwrites an existing row. */
	restore(record: Row): Promise<Row>;
}

export interface Repository<Row extends VersionedRecord, D = Draft<Row>, P = Patch<Row>>
	extends RecordReader<Row>, RecordWriter<Row, D, P>, RecordRemoval<Row> {}

/** The slice of a repository an in-place edit needs. */
export type Patchable<Row extends VersionedRecord, P> = Pick<Repository<Row, unknown, P>, 'get' | 'update'>;
