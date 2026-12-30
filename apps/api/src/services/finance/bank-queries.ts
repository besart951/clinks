import type { BankEntryView, BankImportView } from '@clinks/contracts/finance';
import { invoiceFromRow } from './invoice-rows.ts';
import type { Tx } from '@clinks/db/scope';
import { paymentSuggestions } from '@clinks/domain/camt';
import { toContactable } from '@clinks/domain/party-contactable';
import type { Invoice } from '@clinks/domain/invoices';
import { loadPartyAggregates } from '../parties/aggregate.ts';
import type { Selectable, InferResult } from 'kysely';
import type { Database } from '@clinks/db/schema';

function statements(tx: Tx) {
	return tx
		.selectFrom('bankImports')
		.leftJoin('users', 'users.id', 'bankImports.importedBy')
		.selectAll('bankImports')
		.select(['users.firstName', 'users.lastName', 'users.email']);
}

type Statement = InferResult<ReturnType<typeof statements>>[number];

function view(row: Statement, repeated: boolean): BankImportView {
	return {
		repeated,
		id: row.id,
		fileName: row.fileName,
		kind: row.kind,
		importedAt: row.importedAt.toISOString(),
		importedBy: `${row.firstName ?? ''} ${row.lastName ?? ''}`.trim() || (row.email ?? ''),
		credits: row.credits,
		booked: row.booked,
		duplicates: row.duplicates,
	};
}

export async function importView(tx: Tx, id: string, repeated: boolean) {
	return view(await statements(tx).where('bankImports.id', '=', id).executeTakeFirstOrThrow(), repeated);
}

export async function recentStatements(tx: Tx) {
	const rows = await statements(tx).orderBy('bankImports.importedAt', 'desc').limit(20).execute();
	return rows.map((row) => view(row, false));
}

export async function openCredits(tx: Tx): Promise<BankEntryView[]> {
	const entries = await tx
		.selectFrom('bankEntries')
		.selectAll()
		.where('status', '=', 'open')
		.orderBy('bookedOn', 'desc')
		.execute();
	if (entries.length === 0) return [];
	const rows = await tx.selectFrom('invoices').selectAll().where('status', 'not in', ['draft', 'cancelled']).execute();

	const invoices = rows.map(invoiceFromRow);
	const aggregates = await loadPartyAggregates(
		tx,
		invoices.map((invoice) => invoice.partyId),
	);
	const name = (invoice: Invoice) => {
		const agg = aggregates.get(invoice.partyId);
		return agg ? toContactable(agg, 'billing').displayName : '';
	};
	const suggest = paymentSuggestions(invoices, name);
	return entries.map((entry) => ({
		...entryView(entry),
		suggestions: suggest(entry),
	}));
}

function entryView(entry: Selectable<Database['bankEntries']>) {
	return {
		id: entry.id,
		importId: entry.importId,
		date: String(entry.bookedOn),
		amount: entry.amount,
		currency: entry.currency,
		reference: entry.reference,
		debtor: entry.debtor,
		info: entry.info,
		status: entry.status,
		invoiceId: entry.invoiceId,
	};
}
