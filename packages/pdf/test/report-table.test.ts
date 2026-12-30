import { expect, it } from 'vitest';
import { flowTables, type TableSurface } from '../src/report-table.ts';
import type { ReportTable } from '../src/report.ts';

const area = { margin: 0, width: 120, top: 106, bottom: 6 };
const column = { label: 'Besuch', width: 1 };
const font = { widthOfTextAtSize: (value: string) => value.length };

function layout(...tables: ReportTable[]) {
	const pages: string[][] = [[]];
	const record = (text: string) => pages[pages.length - 1].push(text);
	const paper: TableSurface = {
		fonts: { regular: font, bold: font },
		newPage() {
			pages.push([]);
		},
		heading: record,
		empty() {
			record('–');
		},
		row(_columns, cells, y, height) {
			expect(y - height).toBeGreaterThanOrEqual(area.bottom);
			record(cells[0].join(' '));
		},
	};
	flowTables(tables, area, paper);
	return pages;
}

it('keeps the heading with the first visit when a new table will fit on the next page', () => {
	expect(
		layout({ columns: [column], rows: [['A']] }, { columns: [column], heading: 'Team', rows: [['B\nC']] }),
	).toEqual([
		['Besuch', 'A'],
		['Team', 'Besuch', 'B C'],
	]);
});

it('repeats the title before each continuation and prints every line exactly once', () => {
	const note = Array.from({ length: 12 }, (_, i) => String(i)).join('\n');
	expect(layout({ columns: [column], heading: 'Team', rows: [[note]], total: ['Total'] })).toEqual([
		['Team', 'Besuch', '0 1 2 3 4'],
		['Team', 'Besuch', '5 6 7 8 9'],
		['Team', 'Besuch', '10 11', 'Total'],
	]);
});

it('stops an impossible layout before producing blank continuation pages', () => {
	expect(() => layout({ columns: [{ label: 'X\n'.repeat(12), width: 1 }], rows: [['A']] })).toThrow(RangeError);
});
