import type { SyncWriteRequest } from '@clinks/contracts/sync';
import type { Tx } from '@clinks/db/scope';
import type { AttachmentTarget } from '@clinks/domain/documents';
import type { SyncedTableName } from '@clinks/sync-schema/tables';
import { checkInvoiceAppointments } from '../finance/visit-billing.ts';
import type { MemberScope } from '../permissions.ts';
import { checkReferences } from './references.ts';
import type { Fields } from './rows.ts';

export type CheckReferences = (table: SyncedTableName, fields: Fields) => Promise<void>;

export function batchReferences(tx: Tx, scope: MemberScope, request: SyncWriteRequest, importing: boolean) {
	const pending: { table: SyncedTableName; fields: Fields }[] = [];
	const expenses = new Set(request.ops.filter((op) => op.table === 'expenses' && op.op === 'PUT').map((op) => op.id));
	const receipts: AttachmentTarget[] = [];

	const check: CheckReferences = async (table, fields) => {
		if (importing) {
			pending.push({ table, fields });
			return;
		}
		// A receipt is written first to satisfy expenses.receipt_id. Only its reverse
		// link can resolve later. Check users, folders and private tasks immediately.
		if (table === 'documents' && expenses.size && Array.isArray(fields.targets)) {
			const targets: AttachmentTarget[] = [];
			for (const target of fields.targets as AttachmentTarget[]) {
				if (target.kind === 'expense' && expenses.has(target.id)) receipts.push(target);
				else targets.push(target);
			}
			return checkReferences(tx, scope, table, { ...fields, targets });
		}
		return checkReferences(tx, scope, table, fields);
	};

	async function verify() {
		for (const { table, fields } of pending) {
			await checkReferences(tx, scope, table, fields);
			if (table === 'invoices') await checkInvoiceAppointments(tx, fields, null);
		}
		if (receipts.length) await checkReferences(tx, scope, 'documents', { targets: receipts });
	}
	return { check, verify };
}
