import { describe, expect, it } from 'vitest';
import type { InvoiceLine } from '@clinks/domain/invoices';
import type { InvoiceId, PartyId, TenantId, UserId, AppointmentId } from '@clinks/domain/ids';
import {
	hourlySuggestion,
	invoiceSuggestions,
	type LineSuggestion,
} from '../src/lib/features/finance/invoice-suggestions.ts';

const line = (description: string, extra: Partial<InvoiceLine> = {}): InvoiceLine => ({
	description,
	quantity: 1,
	unitPrice: 5000,
	vatRate: 0,
	...extra,
});
const tariff = (code: string, description: string): LineSuggestion => ({
	label: code + ' ' + description,
	line: line(description, { code }),
});
const standards = [
	tariff('7301', 'Sitzungspauschale allgemeine Physiotherapie'),
	tariff('7311', 'Sitzungspauschale aufwändige Physiotherapie'),
];
const tenantId = 't' as TenantId;
const partyId = 'p' as PartyId;
const recipient = { tenantId, partyId, asOf: '2026-11-23' };
type Bill = Parameters<typeof invoiceSuggestions>[1][number];
const bill = (day: number, lines: InvoiceLine[], extra: Partial<Bill> = {}): Bill => ({
	id: String(day) as InvoiceId,
	tenantId,
	partyId,
	kind: 'invoice',
	status: 'open',
	issueDate: '2026-11-' + day,
	lines,
	appointmentIds: [],
	...extra,
});
describe('invoice suggestions', () => {
	it('keeps a safe hourly standard even when the new recipient has no history', () => {
		const hour = hourlySuggestion('Pflegeeinsatz', true);
		expect(
			invoiceSuggestions([hour], [bill(10, [line('Vertraulich')], { partyId: 'other' as PartyId })], recipient),
		).toEqual([{ label: 'Pflegeeinsatz', unit: 'hour', line: line('Pflegeeinsatz', { unitPrice: 7680 }) }]);
	});
	it('uses only current standards before a recipient is selected and skips one-off items', () => {
		const invoice = bill(11, [line('Termin'), line('Termin'), line('Tarifposition 7301 · Allgemeine Physiotherapie')]);
		expect(invoiceSuggestions(standards, [invoice, bill(12, invoice.lines)], null)).toEqual(standards);
		expect(invoiceSuggestions(standards, [invoice], recipient)).toEqual(standards);
	});
	it('ranks by distinct invoices, last use and label, retaining the limit', () => {
		const a = line('Material');
		const b = line('Beratung');
		const c = line('Bandage');
		const bills = [bill(10, [a, b, c]), bill(11, [a]), bill(12, [a]), bill(13, [b, b, b]), bill(14, [c])];
		const entries = invoiceSuggestions(standards, bills, recipient);
		expect(entries.map((e) => e.label)).toEqual(['Material', 'Bandage', 'Beratung', ...standards.map((e) => e.label)]);
		expect(entries[2].history?.count).toBe(2);
		expect(invoiceSuggestions(standards, bills.reverse(), recipient, 1)).toEqual(entries.slice(0, 1));
	});
	it('uses the latest valid price and VAT together without importing old dates, quantity or provider', () => {
		const older = line('Material (Termin 12.11.2026)');
		const latest = line('Material', {
			unitPrice: 6500,
			quantity: 4,
			vatRate: 810,
			date: '2026-11-13',
			providerId: 'old' as UserId,
		});
		const result = invoiceSuggestions([], [bill(13, [latest]), bill(12, [older]), bill(30, [older])], recipient);
		expect(result).toEqual([
			{
				label: 'Material',
				line: line('Material', { unitPrice: 6500, vatRate: 810 }),
				history: { count: 2, last: '2026-11-13', catalog: false },
			},
		]);
	});
	it('counts legacy and coded positions together, uses the current catalog once and drops retired codes', () => {
		const old = line('Tarifposition 7311 · Andere Benennung (10.10.2026)', { unitPrice: 5 });
		const coded = line('Privater alter Text', { code: '7311', tariff: 'old', unitPrice: 50, vatRate: 810 });
		const retired = line('Alt', { code: '9999' });
		const bills = [bill(10, [old, retired]), bill(11, [coded, retired])];
		const items = invoiceSuggestions(standards, bills, recipient);
		expect(items.map((s) => s.line)).toEqual([standards[1].line, standards[0].line]);
		expect(items[0].history).toEqual({ count: 2, last: '2026-11-11', catalog: true });
		expect(invoiceSuggestions([], bills, recipient)).toEqual([]);
	});
	it('never reuses linked visit titles or dated billing periods', () => {
		const source = [line('Betreuung anderes Dossier'), line('Pflege 2026-11-01 – 2026-11-09')];
		const linked = { appointmentIds: ['x' as AppointmentId] };
		expect(
			invoiceSuggestions(
				[],
				[bill(10, source, linked), bill(11, source, linked), bill(12, source), bill(13, [source[1]])],
				recipient,
			),
		).toEqual([]);
	});
	it('excludes drafts, credits, cancellations, other recipients and mismatched tenants even in cached data', () => {
		const lines = [line('Privat')];
		expect(
			invoiceSuggestions(
				[],
				[
					bill(10, lines),
					bill(11, lines, { kind: 'credit_note' }),
					bill(12, lines, { status: 'draft' }),
					bill(13, lines, { status: 'cancelled' }),
					bill(14, lines, { partyId: 'other' as PartyId }),
					bill(15, lines, { tenantId: 'other' as TenantId }),
				],
				recipient,
			),
		).toEqual([]);
	});
});
