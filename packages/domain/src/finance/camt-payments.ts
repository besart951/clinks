import { creditorReference, qrReference } from './qr-bill.ts';
import { invoiceTotals } from './money.ts';
import type { Invoice } from './invoices.ts';
import type { Rappen } from '../shared/records.ts';

/** The references a payment for an invoice can carry: its QR reference and its Creditor Reference. */
export function invoiceReferences(number: string): string[] {
	if (!/\d/.test(number)) return [];
	return [qrReference(number), creditorReference(number)];
}

type Matchable = Pick<Invoice, 'id' | 'number' | 'status' | 'lines' | 'payments' | 'reminders' | 'partyId'>;

type ReferencedInvoice = Pick<Invoice, 'number' | 'status'>;
type CreditReference = { reference: string; currency?: string };
type OpenCredit = { amount: Rappen; debtor: string; currency?: string };

/** Build once per statement. A reference shared by two invoices needs a human decision. */
export function creditMatcher<T extends ReferencedInvoice>(invoices: readonly T[]) {
	const index = new Map<string, T | null>();
	for (const invoice of invoices) {
		if (invoice.status === 'draft' || invoice.status === 'cancelled') continue;
		for (const ref of invoiceReferences(invoice.number)) {
			index.set(ref, index.has(ref) ? null : invoice);
		}
	}
	return (credit: CreditReference) =>
		credit.currency !== undefined && credit.currency !== 'CHF' ? null : (index.get(credit.reference) ?? null);
}

export function matchCredit<T extends ReferencedInvoice>(credit: CreditReference, invoices: readonly T[]) {
	return creditMatcher(invoices)(credit);
}

/** Balances and recipient names are fixed for the lifetime of one list of open credits. */
function possiblePayments<T extends Matchable>(invoices: readonly T[], nameOf: (invoice: T) => string) {
	const candidates = invoices.flatMap((invoice) => {
		if (invoice.status === 'draft' || invoice.status === 'cancelled') return [];
		const balance = invoiceTotals(invoice).balance;
		if (balance <= 0) return [];
		const recipient = nameOf(invoice);
		const terms = recipient
			.toLowerCase()
			.split(/\s+/)
			.filter((part) => part.length > 2);
		return [{ invoice, balance, recipient, terms }];
	});
	return (credit: OpenCredit) => {
		if (credit.currency !== undefined && credit.currency !== 'CHF') return [];
		const debtor = credit.debtor.toLowerCase();
		// Exact amounts rank above name matches. An invoice matching both comes first.
		return candidates
			.flatMap((candidate) => {
				const amount = candidate.balance === credit.amount;
				const named = candidate.terms.some((part) => debtor.includes(part));
				const score = (amount ? 2 : 0) + (named ? 1 : 0);
				return score ? [{ candidate, score }] : [];
			})
			.sort((a, b) => b.score - a.score || a.candidate.invoice.number.localeCompare(b.candidate.invoice.number))
			.slice(0, 3)
			.map((item) => item.candidate);
	};
}

export function suggestInvoices<T extends Matchable>(
	credit: OpenCredit,
	invoices: readonly T[],
	nameOf: (invoice: T) => string,
): T[] {
	return possiblePayments(invoices, nameOf)(credit).map(({ invoice }) => invoice);
}

export function paymentSuggestions<T extends Matchable>(invoices: readonly T[], nameOf: (invoice: T) => string) {
	const match = possiblePayments(invoices, nameOf);
	return (credit: OpenCredit) =>
		match(credit).map(({ invoice, balance, recipient }) => ({
			invoiceId: invoice.id,
			number: invoice.number,
			recipient,
			balance,
		}));
}
