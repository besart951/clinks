import { nextInvoiceNumber } from '@clinks/domain/money';
import type { Invoice } from '@clinks/domain/invoices';
import type { TableReader } from '../../data/database.ts';
import type { RequestContext } from '../../data/repository.ts';
import { checkPhysioInvoiceWrite } from './physio-billing.ts';
import type { MockInvoiceArchive } from './invoice-archive.ts';
import type { DemoRuleMap } from '../rules.ts';

/** Mirror assign_invoice_number in the same transaction as the new row.
 * The demo's deletion log retains numbers reserved for undo. */
function assignNumber(db: TableReader, invoice: Invoice) {
	const { tenantId, id, issueDate } = invoice;
	const deleted = db
		.table('audit')
		.filter(
			(entry) => entry.tenantId === tenantId && entry.action === 'invoice.deleted' && entry.target.kind === 'invoice',
		);
	const reservation = deleted.find((entry) => entry.target.id === id);
	if (reservation) return reservation.target.label;
	const issued = db.table('invoices').filter((row) => row.tenantId === tenantId);
	return nextInvoiceNumber(
		[...issued, ...deleted.map((entry) => ({ number: entry.target.label }))],
		Number(issueDate.slice(0, 4)),
	);
}

export function financeRules(
	db: TableReader,
	context: RequestContext,
	archive: Pick<MockInvoiceArchive, 'invoiceChanged'>,
) {
	return {
		invoices: {
			label: (row) => row.number,
			check: (before, after) => {
				checkPhysioInvoiceWrite(db, context, before, after);
				after.number = before?.number ?? assignNumber(db, after);
			},
			after: (before, after) => archive.invoiceChanged(before, after),
		},
		expenses: { label: (row) => row.description },
	} satisfies DemoRuleMap;
}
