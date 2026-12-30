import type { Tx } from '@clinks/db/scope';
import type { SyncedTableName } from '@clinks/sync-schema/tables';
import { restricted } from './errors.ts';
import { ApiError } from '../../errors.ts';
import type { CheckReferences } from './batch-references.ts';
import type { Operation } from './policies.ts';
import type { PersistContext, TableHooks, WriteScope } from './row-hooks.ts';
import { dbToFields, fieldsToDb, type ReadRow, type Fields } from './rows.ts';
import { checkPartyKinds } from './parties.ts';
import { decodeWrite, enforceOperation, enforceDelete, validate, enforceWriteInvariants } from './validation.ts';

/** The row lock, checks, effects and mutation share the batch transaction for uploads and imports. */
export class RowWriter {
	readonly #now: () => Date;
	readonly #hooks: TableHooks;

	constructor(now: () => Date, hooks: TableHooks) {
		this.#now = now;
		this.#hooks = hooks;
	}

	async apply(
		tx: Tx,
		scope: WriteScope & { importing: boolean; checkReferences: CheckReferences },
		table: SyncedTableName,
		op: Operation,
		current: ReadRow,
	) {
		enforceOperation(table, op.op);
		const id = op.id;
		const context = { tx, scope, id, importing: scope.importing };
		if (op.op === 'DELETE') return this.#remove(context, table, (await current())?.stored ?? null);
		const fields = decodeWrite(table, op.data);
		const existing = await current();
		// A missing patch target is already gone. Retrying a legacy import must preserve later edits.
		if ((op.op === 'PATCH' && !existing) || (scope.importing && existing)) return null;
		const stored = existing?.stored ?? null;
		// PowerSync can omit null columns on insert.
		const merged = { ...(stored ?? dbToFields(table, {})), ...fields };
		validate(table, merged, stored ?? undefined);
		await checkPartyKinds(tx, table, id, merged);
		const change = { stored, fields, merged };
		if (enforceWriteInvariants(scope, table, op.op, change) === 'skip') return null;
		const hooks = this.#hooks[table];
		const references = hooks?.references?.(change) ?? fields;
		await scope.checkReferences(table, references);

		const prepared = await hooks?.prepare?.(context, change);
		const values = { ...fieldsToDb(table, op.op === 'PUT' ? merged : fields), ...prepared?.values };
		await scope.plan.changing(tx, table, id, stored, merged);
		const now = this.#now();
		if (existing) {
			await tx
				.updateTable(table)
				.set({ ...values, revision: existing.revision + 1, updatedAt: now })
				.where('id', '=', id)
				.execute();
		} else {
			await tx
				.insertInto(table)
				.values({ ...values, id, tenantId: scope.tenantId, revision: 1, createdAt: now, updatedAt: now })
				.execute();
		}
		await prepared?.afterSave?.();
		return existing ? ('updated' as const) : ('created' as const);
	}

	async #remove(context: PersistContext, table: SyncedTableName, stored: Fields | null) {
		const {
			tx,
			scope: { plan },
			id,
		} = context;
		enforceDelete(table, stored);
		plan.check(table, 'DELETE', stored, null);
		if (!stored) return null;
		await plan.changing(tx, table, id, stored, null);
		const deleted = await tx
			.deleteFrom(table)
			.where('id', '=', id)
			.executeTakeFirst()
			.catch((error: unknown) => {
				// A clinical record or an invoice can still hold a party reference.
				if (table === 'parties' && restricted.has((error as { code?: string }).code ?? ''))
					throw new ApiError(409, 'error.ws.party_in_use');
				throw error;
			});
		if (deleted.numDeletedRows === 0n) return null;
		await this.#hooks[table]?.removed?.(context, stored);
		return 'deleted' as const;
	}
}
