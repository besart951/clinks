import { describe, expect, it } from 'vitest';
import { columnName, xlsxWorkbook } from '../src/lib/features/export/xlsx';

describe('xlsx', () => {
	it('names columns like Excel', () => {
		expect([0, 25, 26, 27, 701, 702].map(columnName)).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
	});

	it('writes a workbook with a filterable sheet, dates and times as values', () => {
		const workbook = xlsxWorkbook([
			{
				name: 'Einsätze',
				columns: [
					{ label: 'Datum', width: 12 },
					{ label: 'Beginn', width: 8 },
					{ label: 'Klient & Ort', width: 24 },
					{ label: 'Minuten', width: 8 },
				],
				rows: [[{ date: '2026-11-30' }, { time: '08:30' }, 'Meier <Biel>', 45]],
			},
		]);
		const text = new TextDecoder().decode(workbook);
		expect(text).toContain('<autoFilter ref="A1:D2"/>');
		expect(text).toContain('<c r="A2" s="2"><v>46356</v></c>');
		expect(text).toContain('<c r="B2" s="3"><v>0.3541666666666667</v></c>');
		expect(text).toContain('Meier &lt;Biel&gt;');
	});
});
