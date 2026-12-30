import type { Draft, Patch, Repository } from '@clinks/contracts/repository';
import { newId, type TenantId } from '@clinks/domain/ids';
import type { TenantOwned } from '@clinks/domain/records';
import { recordToRow, rowToRecord, type SqliteRow } from '@clinks/sync-schema/mapping';
import type { SyncedTableName } from '@clinks/sync-schema/tables';
import type { ZodType } from 'zod';
import { ApiError } from '../data/api-error.ts';
import { stamp } from '../data/database.ts';
import {
	type RecordPolicy,
	type RepositoryContext,
	requireVisible,
	revise,
	revisionConflict,
	validateRecord,
} from '../data/record-policy.ts';
import {
	insertRecord,
	scopedRead,
	scopedTransaction,
	type ActiveScope,
	type SqlReader,
	type SqlWriter,
	type SyncStore,
} from './store.ts';

interface SyncedRepositoryConfig<Row> extends RecordPolicy<Row> {
	table: SyncedTableName;
	schema: ZodType;
}

/** Offline SQLite writes are authorized again by the API when PowerSync uploads them. */
export class SyncedRepository<Row extends TenantOwned> implements Repository<Row> {
	readonly #store: SyncStore;
	readonly #context: RepositoryContext;
	readonly #config: SyncedRepositoryConfig<Row>;

	constructor(store: SyncStore, context: RepositoryContext, config: SyncedRepositoryConfig<Row>) {
		this.#store = store;
		this.#context = context;
		this.#config = config;
	}

	list(where: (row: Row) => boolean = () => true): Promise<Row[]> {
		const { table, read, visible } = this.#config;
		return scopedRead(this.#store, this.#context, read, async (tx, { tenantId }) => {
			const rows = await tx.getAll<SqliteRow>(`SELECT * FROM ${table} WHERE tenant_id = ?`, [tenantId]);
			return rows.map((row) => rowToRecord<Row>(table, row)).filter((row) => (visible?.(row) ?? true) && where(row));
		});
	}

	get(id: Row['id']): Promise<Row> {
		return scopedRead(this.#store, this.#context, this.#config.read, this.prepareGet(id));
	}
	prepareGet(id: Row['id']) {
		return (tx: SqlReader, { tenantId }: ActiveScope) => this.#find(tx, id, tenantId);
	}

	create(draft: Draft<Row>, id: Row['id'] = newId()): Promise<Row> {
		return scopedTransaction(this.#store, this.#context, this.#config.write, this.prepareCreate(draft, id));
	}
	prepareCreate(draft: Draft<Row>, id: Row['id']) {
		return (tx: SqlWriter, { tenantId }: ActiveScope) => {
			const record = stamp<Row>({ ...draft, id, tenantId } as Row);
			return this.#insert(tx, record);
		};
	}

	update(id: Row['id'], revision: number, patch: Patch<Row>): Promise<Row> {
		return scopedTransaction(this.#store, this.#context, this.#config.write, this.prepareUpdate(id, revision, patch));
	}
	prepareUpdate(id: Row['id'], revision: number, patch: Patch<Row>) {
		const { table } = this.#config;
		return async (tx: SqlWriter, scope: ActiveScope) => {
			const current = await this.#find(tx, id, scope.tenantId);
			scope.check();
			const { next, changes } = revise(this.#context, this.#config, current, revision, patch);
			// Queue just the edited fields, preserving concurrent changes to other columns.
			const row = recordToRow(table, changes);
			const assignments = Object.keys(row)
				.map((column) => `${column} = ?`)
				.join(', ');
			await tx.execute(`UPDATE ${table} SET ${assignments} WHERE id = ? AND tenant_id = ?`, [
				...Object.values(row),
				id,
				scope.tenantId,
			]);
			return next;
		};
	}

	remove(id: Row['id']): Promise<void> {
		return scopedTransaction(this.#store, this.#context, this.#config.write, this.prepareRemove(id));
	}
	prepareRemove(id: Row['id'], revision?: number) {
		const { table } = this.#config;
		return async (tx: SqlWriter, scope: ActiveScope) => {
			const current = await this.#find(tx, id, scope.tenantId);
			if (revision !== undefined && current.revision !== revision) throw revisionConflict(this.#context);
			scope.check();
			await tx.execute(`DELETE FROM ${table} WHERE id = ? AND tenant_id = ?`, [id, scope.tenantId]);
		};
	}

	restore(record: Row): Promise<Row> {
		return scopedTransaction(this.#store, this.#context, this.#config.write, (tx, { tenantId }) => {
			if (record.tenantId !== tenantId)
				throw new ApiError('unauthorized', this.#context.localize('error.unauthorized'));
			return this.#insert(tx, record);
		});
	}

	async #insert(tx: SqlWriter, record: Row) {
		const { table, schema } = this.#config;
		validateRecord(this.#context, schema, record);
		// Check inside the same write lock. Never let a second undo replace an existing row.
		if (await tx.getOptional(`SELECT id FROM ${table} WHERE id = ?`, [record.id]))
			throw revisionConflict(this.#context);
		await insertRecord(tx, table, record);
		return record;
	}

	async #find(tx: SqlReader, id: string, tenantId: TenantId): Promise<Row> {
		const { table } = this.#config;
		const row = await tx.getOptional<SqliteRow>(`SELECT * FROM ${table} WHERE id = ? AND tenant_id = ?`, [
			id,
			tenantId,
		]);
		return requireVisible(this.#context, this.#config, row && rowToRecord<Row>(table, row));
	}
}
