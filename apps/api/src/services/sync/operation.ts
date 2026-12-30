import type { Tx } from '@clinks/db/scope';
import { syncedTables } from '@clinks/sync-schema/tables';
import { lockOnce } from './rows.ts';
import { audit } from '../audit.ts';
import type { Batch } from './batch.ts';
import type { RowWriter } from './writer.ts';
import { authorizedTable, prepareOperation, type Operation } from './policies.ts';

export function operationWriter(writer: Pick<RowWriter, 'apply'>, now: () => Date) {
	return async function apply(tx: Tx, batch: Batch, op: Operation) {
		const {
			scope: { tenantId, userId },
			roleCheck,
			plan,
			importing,
			references,
			caller,
		} = batch;
		const table = authorizedTable(op, tenantId, roleCheck);
		const current = lockOnce(tx, table, op.id);
		const prepared = await prepareOperation(
			{ tx, current, scope: batch.scope, roleCheck, caller, importing, now },
			op,
			table,
		);
		if (prepared === 'skip') return;
		const action = await writer.apply(
			tx,
			{ tenantId, userId, plan, roleCheck, importing, checkReferences: references.check },
			table,
			prepared?.op ?? op,
			current,
		);
		if (action) await prepared?.afterWrite?.();
		const subject = syncedTables[table].audit;
		if (action && subject)
			await audit(tx, { action: subject + '.' + action, actorId: userId, tenantId, target: op.id }, caller);
	};
}
