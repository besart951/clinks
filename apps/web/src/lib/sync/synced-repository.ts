import type { Draft, Patch, Repository, VersionedRecord } from '@clinks/contracts/repository';
import { newId, type TenantId } from '@clinks/domain/ids';
import type { Permission } from '@clinks/domain/types';
import { recordToRow, rowToRecord, type SqliteRow } from '@clinks/sync-schema/mapping';
import type { SyncedTableName } from '@clinks/sync-schema/tables';
import type { ZodType } from 'zod';
import { MockApiError } from '../data/database.ts';
import { validationError, type RequestContext } from '../data/repository.ts';
import type { SyncEngine } from './sync-engine.svelte.ts';

type Synced = VersionedRecord & { tenantId: TenantId; updatedAt: string };

interface SyncedRepositoryConfig<Row> {
	visible?: (row: Row) => boolean;
	table: SyncedTableName;
	read: Permission | null;
	write: Permission | null;
	schema: ZodType;
}

/**
 * Tenant data in the synced local database. Reads and writes are local and work offline; PowerSync
 * uploads the writes and the API checks them again (permission, domain rules, tenant).
 */
export class SyncedRepository<Row extends Synced> implements Repository<Row> {
	readonly #engine: SyncEngine;
	readonly #context: RequestContext;
	readonly #config: SyncedRepositoryConfig<Row>;

	constructor(engine: SyncEngine, context: RequestContext, config: SyncedRepositoryConfig<Row>) {
		this.#engine = engine;
		this.#context = context;
		this.#config = config;
	}

	async list(where: (row: Row) => boolean = () => true): Promise<Row[]> {
		const tenantId = this.#authorize(this.#config.read);
		const database = await this.#engine.database();
		const rows = await database.getAll<SqliteRow>(`SELECT * FROM ${this.#config.table} WHERE tenant_id = ?`, [
			tenantId,
		]);
		return rows
			.map((row) => rowToRecord<Row>(this.#config.table, row))
			.filter((row) => (this.#config.visible?.(row) ?? true) && where(row));
	}

	async get(id: Row['id']): Promise<Row> {
		const tenantId = this.#authorize(this.#config.read);
		const row = await this.#find(id, tenantId);
		if (!row || this.#config.visible?.(row) === false)
			throw new MockApiError('not_found', this.#context.localize('error.ws.not_found'));
		return row;
	}

	async create(draft: Draft<Row>, id: Row['id'] = newId()): Promise<Row> {
		const tenantId = this.#authorize(this.#config.write);
		const now = new Date().toISOString();
		const record = { ...draft, id, tenantId, revision: 1, createdAt: now, updatedAt: now } as unknown as Row;
		this.#validate(record);
		await this.#insert(record);
		return record;
	}

	async update(id: Row['id'], revision: number, patch: Patch<Row>): Promise<Row> {
		const tenantId = this.#authorize(this.#config.write);
		const database = await this.#engine.database();
		return database.writeTransaction(async (tx) => {
			const row = await tx.getOptional<SqliteRow>(
				`SELECT * FROM ${this.#config.table} WHERE id = ? AND tenant_id = ?`,
				[id, tenantId],
			);
			if (!row) throw new MockApiError('not_found', this.#context.localize('error.ws.not_found'));
			const current = rowToRecord<Row>(this.#config.table, row);
			if (this.#config.visible?.(current) === false)
				throw new MockApiError('not_found', this.#context.localize('error.ws.not_found'));
			if (current.revision !== revision) throw new MockApiError('conflict', this.#context.localize('error.conflict'));
			const next = {
				...current,
				...patch,
				id,
				tenantId,
				revision: revision + 1,
				updatedAt: new Date().toISOString(),
			} as Row;
			this.#validate(next, current);
			// Only the changed fields go into the upload, so a concurrent edit of other fields survives.
			const changes = recordToRow(this.#config.table, { ...patch, revision: next.revision, updatedAt: next.updatedAt });
			const columns = Object.keys(changes);
			await tx.execute(
				`UPDATE ${this.#config.table} SET ${columns.map((column) => `${column} = ?`).join(', ')} WHERE id = ? AND tenant_id = ?`,
				[...Object.values(changes), id, tenantId],
			);
			return next;
		});
	}

	async remove(id: Row['id']): Promise<void> {
		const tenantId = this.#authorize(this.#config.write);
		const row = await this.#find(id, tenantId);
		if (!row || this.#config.visible?.(row) === false)
			throw new MockApiError('not_found', this.#context.localize('error.ws.not_found'));
		const database = await this.#engine.database();
		await database.execute(`DELETE FROM ${this.#config.table} WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
	}

	/** Puts a removed record back, used by undo. */
	async restore(record: Row): Promise<Row> {
		const tenantId = this.#authorize(this.#config.write);
		if (record.tenantId !== tenantId)
			throw new MockApiError('unauthorized', this.#context.localize('error.unauthorized'));
		this.#validate(record);
		await this.#insert(record);
		return record;
	}

	#insert(record: Row) {
		return this.#engine.insert(this.#config.table, [record]);
	}

	async #find(id: string, tenantId: TenantId): Promise<Row | null> {
		const database = await this.#engine.database();
		const row = await database.getOptional<SqliteRow>(
			`SELECT * FROM ${this.#config.table} WHERE id = ? AND tenant_id = ?`,
			[id, tenantId],
		);
		return row ? rowToRecord<Row>(this.#config.table, row) : null;
	}

	#authorize(permission: Permission | null): TenantId {
		const tenantId = this.#context.tenantId();
		if (!tenantId || !this.#context.can(permission))
			throw new MockApiError('unauthorized', this.#context.localize('error.unauthorized'));
		return tenantId;
	}

	#validate(value: unknown, before?: object) {
		const error = validationError(this.#config.schema, value, (key) => this.#context.localize(key), before);
		if (error) throw error;
	}
}
