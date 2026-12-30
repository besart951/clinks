import type { InvoiceSendInput } from '@clinks/contracts/finance';
import { needsInvoiceIntermediary, prepareReminder, type InvoiceSettings } from '@clinks/domain/invoicing';
import type { Invoice, InvoiceReminder } from '@clinks/domain/invoices';
import { calendarDateIn } from '@clinks/domain/zoned-day';
import type { Tx } from '@clinks/db/scope';
import { ApiError } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Caller, Services } from '../context.ts';
import { withPermission, type MemberScope } from '../permissions.ts';
import type { InvoiceArchiver } from './invoice-archive.ts';
import type { DeliverInvoice } from './invoice-delivery.ts';
import { invoiceFromRow } from './invoice-rows.ts';

export function invoiceCommands(
	services: Pick<Services, 'db' | 'now'>,
	archive: InvoiceArchiver,
	deliver: DeliverInvoice,
) {
	function dispatch(kind: 'invoice' | 'reminder') {
		return (claims: AccessClaims, invoiceId: string, input: InvoiceSendInput, caller: Caller) =>
			withPermission(services.db, claims, 'finance.write', async (tx, scope) => {
				const row = await tx
					.selectFrom('invoices')
					.selectAll()
					.where('id', '=', invoiceId)
					.forUpdate()
					.executeTakeFirst();
				if (!row) throw new ApiError(404, 'error.ws.not_found');
				const invoice = invoiceFromRow(row);
				if (needsInvoiceIntermediary(invoice)) throw new ApiError(409, 'error.ws.physio.intermediary_needed');
				const document =
					kind === 'invoice'
						? await original(tx, scope, invoice, archive)
						: await reminder(tx, scope, invoice, archive, services.now());
				return deliver(tx, scope, { invoiceId, to: input.to, method: input.method, ...document }, caller);
			});
	}
	return { send: dispatch('invoice'), remind: dispatch('reminder') };
}

// An older invoice may predate the archive. Issue its PDF once under the invoice lock.
async function original(tx: Tx, scope: MemberScope, invoice: Invoice, archive: Pick<InvoiceArchiver, 'issue'>) {
	if (invoice.status === 'draft' || invoice.status === 'cancelled')
		throw new ApiError(400, 'error.ws.invoice_not_issued');
	const file = invoice.documentId
		? { documentId: invoice.documentId, sha256: invoice.pdfSha256 ?? null }
		: await archive.issue(tx, scope, invoice.id);
	if (!file) throw new ApiError(400, 'error.ws.invoice_not_issued');
	return { kind: 'invoice', level: null, ...file } as const;
}

async function reminder(
	tx: Tx,
	scope: MemberScope,
	invoice: Invoice,
	archive: Pick<InvoiceArchiver, 'reminder'>,
	now: Date,
) {
	const tenant = await tx
		.selectFrom('tenants')
		.select(['invoiceSettings', 'timeZone'])
		.where('id', '=', scope.tenantId)
		.executeTakeFirstOrThrow();
	const today = calendarDateIn(now.toISOString(), tenant.timeZone || 'Europe/Zurich');
	const plan = prepareReminder(invoice, tenant.invoiceSettings as InvoiceSettings, today);
	if (plan.status === 'none') throw new ApiError(400, 'error.ws.reminder_none');
	if (plan.status === 'not_due') throw new ApiError(400, 'error.ws.reminder_not_due');
	const file = await archive.reminder(tx, scope, invoice.id, plan.notice);
	if (!file) throw new ApiError(400, 'error.ws.invoice_not_issued');
	const record: InvoiceReminder = { ...plan.entry, documentId: file.documentId as InvoiceReminder['documentId'] };
	await tx
		.updateTable('invoices')
		.set((eb) => ({
			reminders: JSON.stringify([...invoice.reminders, record]),
			reminderLevel: record.level,
			revision: eb('revision', '+', 1),
			updatedAt: now,
		}))
		.where('id', '=', invoice.id)
		.execute();
	return { kind: 'reminder', level: record.level, ...file } as const;
}
