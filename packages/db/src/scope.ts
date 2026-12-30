import { sql, type Transaction } from 'kysely';
import type { Db } from './client.ts';
import type { Database } from './schema.ts';

export type Tx = Transaction<Database>;

/** Who a transaction acts for. Row-level security reads both values. */
export interface Scope {
	tenantId: string | null;
	userId: string | null;
}

/** Applies `scope` to the current transaction only (`set_config(..., true)`). */
export async function setScope(tx: Tx, scope: Scope): Promise<void> {
	await sql`select set_config('app.tenant_id', ${scope.tenantId ?? ''}, true), set_config('app.user_id', ${scope.userId ?? ''}, true)`.execute(
		tx,
	);
}

/**
 * Runs `work` in a transaction whose row-level security sees only `scope`.
 * The settings are transaction-local, so a pooled connection never leaks them to the next caller.
 * Use a read-only snapshot when one response combines multiple queries that must see the same permissions and data.
 */
export function inScope<T>(
	db: Db,
	scope: Scope,
	work: (tx: Tx) => Promise<T>,
	options?: { readOnlySnapshot: true },
): Promise<T> {
	const transaction = db.transaction();
	const scoped = options?.readOnlySnapshot
		? transaction.setIsolationLevel('repeatable read').setAccessMode('read only')
		: transaction;
	return scoped.execute(async (tx) => {
		await setScope(tx, scope);
		return work(tx);
	});
}

/**
 * Runs `work` within an existing scoped transaction with `app.user_id` temporarily cleared so tenant-wide
 * system operations (e.g. offboarding visit release, reminder rescheduling) bypass per-user row filters while
 * staying inside the tenant. Restores the calling scope even if the database rejects the work.
 */
export async function asTenantSystem<T>(tx: Tx, scope: Scope, work: (tx: Tx) => Promise<T>): Promise<T> {
	await sql`SAVEPOINT tenant_system_scope`.execute(tx);
	try {
		await setScope(tx, { tenantId: scope.tenantId, userId: null });
		const result = await work(tx);
		await setScope(tx, scope);
		return result;
	} catch (error) {
		await sql`ROLLBACK TO SAVEPOINT tenant_system_scope`.execute(tx);
		throw error;
	} finally {
		await sql`RELEASE SAVEPOINT tenant_system_scope`.execute(tx);
	}
}
