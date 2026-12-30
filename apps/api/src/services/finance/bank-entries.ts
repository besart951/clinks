import type { Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import type { Payment } from '@clinks/domain/invoices';
import { ApiError } from '../../errors.ts';
import { audit } from '../audit.ts';
import type { Caller } from '../context.ts';
import { type MemberScope } from '../permissions.ts';

export async function assignCredit(
	tx: Tx,
	scope: MemberScope,
	caller: Caller,
	now: () => Date,
	entryId: string,
	invoiceId: string,
) {
	const entry = await openEntry(tx, entryId);
	if (entry.currency !== 'CHF') throw new ApiError(400, 'error.ws.bank_currency');
	const invoice = await tx
		.selectFrom('invoices')
		.select(['status'])
		.where('id', '=', invoiceId)
		.forUpdate()
		.executeTakeFirst();
	if (!invoice) throw new ApiError(404, 'error.ws.not_found');
	if (invoice.status === 'draft' || invoice.status === 'cancelled')
		throw new ApiError(400, 'error.ws.invoice_not_issued');
	const updated = await tx
		.updateTable('bankEntries')
		.set({ status: 'booked', invoiceId })
		.where('id', '=', entryId)
		.where('status', '=', 'open')
		.executeTakeFirst();
	if (updated.numUpdatedRows !== 1n) throw new ApiError(409, 'error.ws.bank_entry_done');
	await bookPayment(now, tx, scope, caller, invoiceId, { date: entry.bookedOn, amount: entry.amount, entryId });
}

export async function ignoreCredit(tx: Tx, scope: MemberScope, caller: Caller, entryId: string) {
	await openEntry(tx, entryId);
	const updated = await tx
		.updateTable('bankEntries')
		.set({ status: 'ignored' })
		.where('id', '=', entryId)
		.where('status', '=', 'open')
		.executeTakeFirst();
	if (updated.numUpdatedRows !== 1n) throw new ApiError(409, 'error.ws.bank_entry_done');
	await audit(
		tx,
		{ action: 'bank_entry.ignored', actorId: scope.userId, tenantId: scope.tenantId, target: entryId },
		caller,
	);
}

async function openEntry(tx: Tx, entryId: string) {
	const entry = await tx.selectFrom('bankEntries').selectAll().where('id', '=', entryId).forUpdate().executeTakeFirst();
	if (!entry) throw new ApiError(404, 'error.ws.not_found');
	if (entry.status !== 'open') throw new ApiError(409, 'error.ws.bank_entry_done');
	return entry;
}

/** Appends the payment to the invoice (payments stay open to change after issue, see migration 0018). */
export async function bookPayment(
	now: () => Date,
	tx: Tx,
	scope: MemberScope,
	caller: Caller,
	invoiceId: string,
	payment: Payment,
) {
	await tx
		.updateTable('invoices')
		.set((eb) => ({
			payments: sql`payments || ${JSON.stringify([payment])}::jsonb`,
			revision: eb('revision', '+', 1),
			updatedAt: now(),
		}))
		.where('id', '=', invoiceId)
		.execute();
	await audit(
		tx,
		{
			action: 'invoice.payment_booked',
			actorId: scope.userId,
			tenantId: scope.tenantId,
			target: invoiceId,
			meta: { amount: payment.amount, entry: payment.entryId },
		},
		caller,
	);
}
