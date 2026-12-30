import { describe, it, expect } from 'vitest';
import { monthBudget } from '@clinks/domain/care-budget';
import type { PartyId } from '@clinks/domain/ids';
import { canExportMonth, monthWorkbook } from '../src/lib/features/care/month-export';
import { xlsxWorkbook } from '../src/lib/features/export/xlsx';
import type { ClientMonthRow } from '../src/lib/features/care/care-months.svelte.ts';

function example(name: string, missing = false): ClientMonthRow {
	const month = {
		visits: 1,
		uncoveredVisits: Number(missing),
		ordered: { a: 0, b: missing ? 0 : 45, c: 0 },
		recorded: { a: 10, b: 60, c: 0 },
	};
	return {
		...month,
		month: '2026-11-01',
		partyId: name as PartyId,
		name,
		amount: 7582,
		needsReason: true,
		closed: null,
		deviation: missing ? null : (70 - 45) / 45,
		budget: monthBudget(month),
	};
}

const view = {
	month: '2026-11-01',
	filter: 'all' as const,
	ready: true,
	rows: [example('=Änne & Co.'), example('Zürich', true)],
	amount: 15163,
};

describe('Spitex monthly workbook', () => {
	it('preserves filtering, order, numeric minutes, empty allowances and the cent from monthly rounding', () => {
		const { sheets } = monthWorkbook((key) => key, view);
		expect(sheets[0].rows).toEqual([
			['2026-11', '=Änne & Co.', 1, 0, 10, -10, 45, 60, -15, 0, 0, 0, 55.56, 75.82, 'ui.ws.care.status_open', 0],
			['2026-11', 'Zürich', 1, null, 10, null, null, 60, null, null, 0, null, null, 75.82, 'ui.ws.care.status_open', 1],
		]);
		expect(sheets[1].rows[0]).toEqual(['2026-11', 'ui.ws.care.all_clients', 2, 2, 20, 120, 0, 151.64, -0.01, 151.63]);
		for (const sheet of sheets) for (const row of sheet.rows) expect(row).toHaveLength(sheet.columns.length);
		const xml = new TextDecoder().decode(xlsxWorkbook(sheets));
		expect(xml).toContain('<c r="B2" t="inlineStr"><is><t xml:space="preserve">=Änne &amp; Co.</t>');
		expect(xml).toContain('<c r="I2"><v>-15</v></c>');
		expect(xml).not.toContain('<f>');
	});
	it('requires the active module, team read and monthly approval rights, rows and a complete first sync', () => {
		const session = { can: () => true, hasModule: () => true };
		const sync = { lastSyncedAt: new Date(0) };
		expect(canExportMonth({ session, sync }, view)).toBe(true);
		expect(canExportMonth({ session, sync: null }, view)).toBe(true);
		expect(canExportMonth({ session, sync: { lastSyncedAt: null } }, view)).toBe(false);
		expect(canExportMonth({ session, sync }, { ...view, rows: [] })).toBe(false);
		expect(canExportMonth({ session, sync }, { ...view, ready: false })).toBe(false);
		expect(canExportMonth({ session: { ...session, hasModule: () => false }, sync }, view)).toBe(false);
		for (const revoked of ['spitex.release', 'spitex.read']) {
			expect(canExportMonth({ session: { ...session, can: (p) => p !== revoked }, sync }, view)).toBe(false);
		}
	});
});
