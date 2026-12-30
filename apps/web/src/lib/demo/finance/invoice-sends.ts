import type { InvoiceSendInput } from '@clinks/contracts/finance';
import { type InvoiceId, type InvoiceSendId } from '@clinks/domain/ids';
import type { Invoice, InvoiceSend } from '@clinks/domain/invoices';
import { needsInvoiceIntermediary, prepareReminder } from '@clinks/domain/invoicing';
import { calendarDateIn } from '@clinks/domain/zoned-day';
import { type RequestContext } from '../../data/repository.ts';
import { allowedCaller, mockError, recheckCaller } from '../repository.ts';
import type { MockInvoiceArchive } from './invoice-archive.ts';
import type { TableTransaction } from '../../data/database.ts';
import type { InvoiceSender } from '../../data/finance/invoice-delivery.ts';
import { recordDelivery, sendView } from './invoice-mail.ts';

type Archive = Pick<MockInvoiceArchive, 'render' | 'issue'>;

/** Rendering is asynchronous. Check access again before saving the PDF, mail and audit entry together. */
export function demoInvoiceSends(
	db: TableTransaction,
	context: RequestContext,
	archive: Archive,
	now: () => Date = () => new Date(),
): InvoiceSender {
	function deliverableInvoice(id: InvoiceId, tenantId: string) {
		const invoice = db.table('invoices').find((row) => row.id === id && row.tenantId === tenantId);
		if (!invoice) throw mockError(context, 'not_found', 'error.ws.not_found');
		if (needsInvoiceIntermediary(invoice)) throw mockError(context, 'conflict', 'error.ws.physio.intermediary_needed');
		return invoice;
	}
	return {
		/** The next reminder level, rendered first (the PDF library is async), then recorded and sent in one request. */
		async remind(invoiceId: InvoiceId, input: InvoiceSendInput): Promise<InvoiceSend> {
			const scope = allowedCaller(context, 'finance.write');
			const { tenantId } = scope;
			const before = deliverableInvoice(invoiceId, tenantId);
			const tenant = db.table('tenants').find((row) => row.id === tenantId)!;
			const day = calendarDateIn(now().toISOString(), tenant.timeZone || 'Europe/Zurich');
			const plan = prepareReminder(before, tenant.invoiceSettings, day);
			if (plan.status === 'none') throw mockError(context, 'validation', 'error.ws.reminder_none');
			if (plan.status === 'not_due') throw mockError(context, 'validation', 'error.ws.reminder_not_due');
			const archived = await archive.render(invoiceId, plan.notice);
			if (!archived) throw mockError(context, 'validation', 'error.ws.invoice_not_issued');
			return db.request(() => {
				const { actorId } = recheckCaller(context, 'finance.write', scope);
				const invoice = deliverableInvoice(invoiceId, tenantId);
				if (invoice.revision !== before.revision || invoice.reminders.length !== before.reminders.length)
					throw mockError(context, 'conflict', 'error.ws.reminder_none');
				const updated: Invoice = {
					...invoice,
					reminders: [...invoice.reminders, { ...plan.entry, documentId: archived.document.id }],
					reminderLevel: plan.entry.level,
					revision: invoice.revision + 1,
					updatedAt: now().toISOString(),
				};
				if (archived.rows.folders) db.table('folders').push(...archived.rows.folders);
				db.table('documents').push(archived.document);
				db.replace(
					'invoices',
					db.table('invoices').map((row) => (row === invoice ? updated : row)),
				);
				return recordDelivery(
					db,
					context,
					updated,
					{ kind: 'reminder', level: plan.entry.level, documentId: archived.document.id, ...input },
					actorId,
				);
			}, ['invoices', 'documents', 'folders', 'invoiceSends', 'mails', 'audit']);
		},

		async send(invoiceId: InvoiceId, input: InvoiceSendInput): Promise<InvoiceSend> {
			const scope = allowedCaller(context, 'finance.write');
			const current = deliverableInvoice(invoiceId, scope.tenantId);
			// Issued before the archive existed (the demo's seed): archived now, once, before it goes out.
			if (!current.documentId && current.status !== 'draft' && current.status !== 'cancelled')
				await archive.issue(invoiceId);
			return db.request(() => {
				const { tenantId, actorId } = recheckCaller(context, 'finance.write', scope);
				const invoice = deliverableInvoice(invoiceId, tenantId);
				if (invoice.status === 'draft' || invoice.status === 'cancelled' || !invoice.documentId)
					throw mockError(context, 'validation', 'error.ws.invoice_not_issued');
				return recordDelivery(
					db,
					context,
					invoice,
					{ kind: 'invoice', level: null, documentId: invoice.documentId, ...input },
					actorId,
				);
			}, ['invoiceSends', 'mails', 'audit']);
		},

		list(invoiceId: InvoiceId): Promise<InvoiceSend[]> {
			return db.request(() => {
				const { tenantId } = allowedCaller(context, 'finance.read');
				return db
					.table('invoiceSends')
					.filter((row) => row.tenantId === tenantId && row.invoiceId === invoiceId)
					.toSorted((left, right) => right.sentAt.localeCompare(left.sentAt) || right.id.localeCompare(left.id))
					.map(sendView);
			});
		},

		/** The demo link of a send, for the log: in the real product only the recipient's mail holds it. */
		demoLink(sendId: InvoiceSendId): string | null {
			const tenantId = context.tenantId();
			if (!tenantId || !context.can('finance.read')) return null;
			return db.table('invoiceSends').find((row) => row.id === sendId && row.tenantId === tenantId)?.token ?? null;
		},
	};
}
