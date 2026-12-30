import type { Draft } from '@clinks/contracts/repository';
import type { StoredDocument } from '@clinks/domain/documents';
import { newId, type DocumentId, type ExpenseId } from '@clinks/domain/ids';
import type { Expense } from '@clinks/domain/invoices';

export interface ExpenseReceipt {
	readonly file: { id: DocumentId; draft: Draft<StoredDocument> };
	readonly expense: { id: ExpenseId; revision: number | null; draft: Draft<Expense> };
}

export type SaveExpenseReceipt = (entry: ExpenseReceipt) => Promise<Expense>;

/** Allocate both keys before writing. Neither row needs a second revision just to link its counterpart. */
export function expenseReceipt(
	editing: Pick<Expense, 'id' | 'revision'> | null,
	draft: Draft<Expense>,
	document: Draft<StoredDocument>,
): ExpenseReceipt {
	const expenseId = editing?.id ?? newId<ExpenseId>();
	const receiptId = newId<DocumentId>();
	return {
		file: {
			id: receiptId,
			draft: { ...document, targets: [{ kind: 'expense', id: expenseId }] },
		},
		expense: {
			id: expenseId,
			revision: editing?.revision ?? null,
			draft: { ...draft, receiptId },
		},
	};
}

/** Choose the same change in either database. Each adapter executes the two prepared writes in its own transaction. */
export function prepareExpenseReceipt<FileWrite, LedgerWrite>(
	{ file, expense }: ExpenseReceipt,
	documents: { prepareCreate(draft: Draft<StoredDocument>, id: DocumentId): FileWrite },
	ledger: {
		prepareCreate(draft: Draft<Expense>, id: ExpenseId): LedgerWrite;
		prepareUpdate(id: ExpenseId, revision: number, draft: Draft<Expense>): LedgerWrite;
	},
) {
	const receipt = documents.prepareCreate(file.draft, file.id);
	const entry =
		expense.revision === null
			? ledger.prepareCreate(expense.draft, expense.id)
			: ledger.prepareUpdate(expense.id, expense.revision, expense.draft);
	return { receipt, entry };
}
