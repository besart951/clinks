import { describe, expect, it } from 'vitest';
import type { InvoiceLine } from '@clinks/domain/invoices';
import { invoiceSuggestions, type LineSuggestion } from '../src/lib/features/finance/invoice-suggestions.ts';

const line = (description: string, extra: Partial<InvoiceLine> = {}): InvoiceLine => ({
	description,
	quantity: 1,
	unitPrice: 5000,
	vatRate: 0,
	...extra,
});
const tariff = (code: string, description: string): LineSuggestion => ({
	label: `${code} ${description}`,
	line: line(description, { code }),
});

describe('invoice suggestions', () => {
	it('offers each tariff position once, before earlier lines', () => {
		const tariffs = [
			tariff('7301', 'Sitzungspauschale allgemeine Physiotherapie'),
			tariff('7311', 'Sitzungspauschale aufwändige Physiotherapie'),
		];
		const invoices = [
			{ lines: [line('Tarifposition 7301 · Allgemeine Physiotherapie'), line('Kinesio-Tape')] },
			{
				lines: [
					line('Sitzungspauschale aufwändige Physiotherapie (23.11.2026)', { code: '7311' }),
					line('Kinesio-Tape'),
				],
			},
		];
		const suggestions = invoiceSuggestions(tariffs, invoices);
		expect(suggestions.map((suggestion) => suggestion.label)).toEqual([
			'7301 Sitzungspauschale allgemeine Physiotherapie',
			'7311 Sitzungspauschale aufwändige Physiotherapie',
			'Kinesio-Tape',
		]);
	});

	it('ranks earlier lines by how often they were billed and keeps the limit', () => {
		const invoices = [
			{ lines: [line('Beratung'), line('Material')] },
			{ lines: [line('Material (Termin 12.11.2026)')] },
		];
		expect(invoiceSuggestions([], invoices, 1).map((suggestion) => suggestion.label)).toEqual(['Material']);
	});
});
