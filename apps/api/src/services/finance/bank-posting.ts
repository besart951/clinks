import type { Database } from '@clinks/db/schema';
import type { Tx } from '@clinks/db/scope';
import { creditMatcher, type BankCredit } from '@clinks/domain/camt';
import type { Selectable } from 'kysely';
import { uuid } from '../../crypto.ts';
import { audit } from '../audit.ts';
import type { Caller } from '../context.ts';
import { type MemberScope } from '../permissions.ts';
import { invoiceStatus } from './invoice-rows.ts';
import { bookPayment } from './bank-entries.ts';

/** Only matching invoices need locks. Re-read them in a stable order so a concurrent
 * cancellation leaves the corresponding credit available for manual assignment. */
async function matchInWorkspace(tx: Tx, credits: readonly BankCredit[]) {
	if (!credits.some((credit) => credit.currency === 'CHF' && credit.reference)) return () => null;
	const query = tx
		.selectFrom('invoices')
		.select(['id', 'number', 'status'])
		.where('status', 'not in', ['draft', 'cancelled']);
	const matcher = (rows: readonly Pick<Selectable<Database['invoices']>, 'id' | 'number' | 'status'>[]) =>
		creditMatcher(rows.map((row) => ({ ...row, status: invoiceStatus(row.status) })));
	const candidate = matcher(await query.execute());
	const ids = new Set<string>();
	for (const credit of credits) {
		const invoice = candidate(credit);
		if (invoice) ids.add(invoice.id);
	}
	if (!ids.size) return () => null;
	const locked = await query
		.where('id', 'in', [...ids])
		.orderBy('id')
		.forUpdate()
		.execute();
	return matcher(locked);
}

export async function postCredits(
	tx: Tx,
	scope: MemberScope,
	caller: Caller,
	now: () => Date,
	importId: string,
	credits: readonly BankCredit[],
) {
	const match = await matchInWorkspace(tx, credits);
	let booked = 0;
	let duplicates = 0;
	for (const credit of credits) {
		const invoice = match(credit);
		const id = uuid();
		const inserted = await insertEntry(tx, scope, importId, id, credit, invoice?.id ?? null);
		if (!inserted) {
			duplicates++;
			continue;
		}
		if (invoice) {
			await bookPayment(now, tx, scope, caller, invoice.id, { date: credit.date, amount: credit.amount, entryId: id });
			booked++;
		}
	}
	await tx.updateTable('bankImports').set({ booked, duplicates }).where('id', '=', importId).execute();
	await audit(
		tx,
		{
			action: 'bank_import.created',
			actorId: scope.userId,
			tenantId: scope.tenantId,
			target: importId,
			meta: { credits: credits.length, booked, duplicates },
		},
		caller,
	);
}

async function insertEntry(
	tx: Tx,
	scope: MemberScope,
	importId: string,
	id: string,
	credit: BankCredit,
	invoiceId: string | null,
): Promise<boolean> {
	const inserted = await tx
		.insertInto('bankEntries')
		.values({
			id,
			tenantId: scope.tenantId,
			importId,
			bankRef: credit.bankRef,
			bookedOn: credit.date,
			amount: credit.amount,
			currency: credit.currency,
			reference: credit.reference,
			debtor: credit.debtor.slice(0, 200),
			info: credit.info.slice(0, 500),
			status: invoiceId ? 'booked' : 'open',
			invoiceId,
		})
		.onConflict((oc) => oc.columns(['tenantId', 'bankRef']).doNothing())
		.returning('id')
		.executeTakeFirst();
	return inserted !== undefined;
}
