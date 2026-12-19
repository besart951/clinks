import { hourlyRates } from '@clinks/domain/billing-rates';
import type { PartyId, TenantId } from '@clinks/domain/ids';
import { vatRates, type Invoice, type InvoiceLine } from '@clinks/domain/invoices';
import type { CalendarDate } from '@clinks/domain/records';

export interface LineSuggestion {
	label: string;
	line: InvoiceLine;
	unit?: 'hour';
	history?: { count: number; last: CalendarDate; catalog: boolean };
}

export function hourlySuggestion(label: string, spitex: boolean): LineSuggestion {
	return {
		label,
		unit: 'hour',
		line: {
			description: label,
			quantity: 1,
			unitPrice: spitex ? hourlyRates.spitex : hourlyRates.other,
			vatRate: spitex ? 0 : 810,
		},
	};
}

type History = Pick<
	Invoice,
	'id' | 'tenantId' | 'partyId' | 'kind' | 'issueDate' | 'status' | 'lines' | 'appointmentIds'
>;
type Recipient = { tenantId: TenantId; partyId: PartyId; asOf: CalendarDate };
const key = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();
const legacyCode = (text: string) => /^(?:Tarifposition|Tariff item)\s+(\d{4})\b/i.exec(text)?.[1];
const dated = /\b(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2})\b/;

/** Match structured or legacy tariffs to the current catalog. Never reuse an old
 * tariff as a free item or a visit title that may concern a payer's other clients. */
function candidate(
	line: InvoiceLine,
	linked: boolean,
	byCode: Map<string, LineSuggestion>,
	byName: Map<string, LineSuggestion>,
) {
	const description = line.description
		.replace(/\s*\([^()]*\d[^()]*\)\s*$/, (suffix) => (dated.test(suffix) ? '' : suffix))
		.trim();
	const embedded = /\b(\d{4})\b/.exec(description)?.[1];
	const code = line.code ?? legacyCode(description) ?? (embedded && byCode.has(embedded) ? embedded : null);
	if (code) return byCode.get(code);
	const standard = byName.get(key(description));
	if (standard) return standard;
	if (
		linked ||
		line.tariff ||
		line.points !== undefined ||
		line.pointValue !== undefined ||
		!description ||
		dated.test(description) ||
		!Number.isSafeInteger(line.unitPrice) ||
		line.unitPrice < 0 ||
		!vatRates.includes(line.vatRate)
	)
		return;
	// Explicit allowlist: no prior service date, provider, quantity or case metadata.
	return { label: description, line: { description, unitPrice: line.unitPrice, vatRate: line.vatRate, quantity: 1 } };
}

/** Count distinct issued invoices. Ties favour the most recent use. The most
 * recent price and tax always travel together. Catalog values supersede history. */
export function invoiceSuggestions(
	standards: readonly LineSuggestion[],
	invoices: readonly History[],
	recipient: Recipient | null,
	limit = 6,
): LineSuggestion[] {
	if (!recipient) return standards.slice(0, limit);
	const byName = new Map(standards.map((s) => [key(s.line.description), s]));
	const byCode = new Map<string, LineSuggestion>();
	for (const standard of standards) {
		const code = standard.line.code ?? legacyCode(standard.line.description);
		if (code && !byCode.has(code)) byCode.set(code, standard);
	}
	const items = new Map<string, { choice: LineSuggestion; count: number; last: CalendarDate; id: History['id'] }>();
	for (const invoice of invoices) {
		if (
			invoice.tenantId !== recipient.tenantId ||
			invoice.partyId !== recipient.partyId ||
			invoice.issueDate > recipient.asOf ||
			invoice.kind !== 'invoice' ||
			invoice.status === 'draft' ||
			invoice.status === 'cancelled'
		)
			continue;
		const distinct = new Map<string, LineSuggestion>();
		for (const line of invoice.lines) {
			const choice = candidate(line, invoice.appointmentIds.length > 0, byCode, byName);
			if (choice) distinct.set(key(choice.line.description), choice);
		}
		for (const [name, choice] of distinct) {
			const item = items.get(name);
			if (!item) items.set(name, { choice, count: 1, last: invoice.issueDate, id: invoice.id });
			else {
				item.count++;
				if (invoice.issueDate > item.last || (invoice.issueDate === item.last && invoice.id > item.id)) {
					item.last = invoice.issueDate;
					item.id = invoice.id;
					item.choice = choice;
				}
			}
		}
	}
	const repeated = [...items.values()]
		.filter((item) => item.count >= 2)
		.sort((a, b) => b.count - a.count || b.last.localeCompare(a.last) || a.choice.label.localeCompare(b.choice.label))
		.map(({ choice, count, last }) => ({ ...choice, history: { count, last, catalog: standards.includes(choice) } }));
	const used = new Set(repeated.map((s) => key(s.line.description)));
	return [...repeated, ...standards.filter((s) => !used.has(key(s.line.description)))].slice(0, limit);
}
