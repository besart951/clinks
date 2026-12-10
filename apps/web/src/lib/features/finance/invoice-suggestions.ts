import type { Invoice, InvoiceLine } from '@clinks/domain/invoices';

export interface LineSuggestion {
	label: string;
	line: InvoiceLine;
}

/** «Tarifposition 7301 · …» or a line with its own code: either way the tariff code it bills. */
function tariffCode(line: InvoiceLine): string | null {
	return line.code ?? /\b(\d{4})\b/.exec(line.description)?.[1] ?? null;
}

/**
 * Items one click away: the tariff positions first, then what earlier invoices billed most often (without the visit
 * date an appointment appended). An earlier line for a tariff position that is already offered is left out, so no
 * code appears twice.
 */
export function invoiceSuggestions(
	tariffs: LineSuggestion[],
	invoices: Pick<Invoice, 'lines'>[],
	limit = 6,
): LineSuggestion[] {
	const offered = new Set(tariffs.map((tariff) => tariff.line.code).filter(Boolean));
	const descriptions = new Set(tariffs.map((tariff) => tariff.line.description));
	const billed = new Map<string, { line: InvoiceLine; count: number }>();
	for (const invoice of invoices)
		for (const line of invoice.lines) {
			const description = line.description.replace(/\s*\([^)]*\d[^)]*\)$/, '').trim();
			if (!description || descriptions.has(description)) continue;
			const code = tariffCode(line);
			if (code && offered.has(code)) continue;
			const entry = billed.get(description);
			if (entry) entry.count += 1;
			else billed.set(description, { line: { ...line, description, quantity: 1 }, count: 1 });
		}
	const frequent = [...billed.values()]
		.sort((left, right) => right.count - left.count)
		.map((entry) => ({ label: entry.line.description, line: entry.line }));
	return [...tariffs, ...frequent].slice(0, limit);
}
