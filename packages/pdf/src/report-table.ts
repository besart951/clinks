import type { FontPair } from './assets.ts';
import type { ReportColumn, ReportTable } from './report-input.ts';
import { type TextMeasure, wrap } from './text-lines.ts';

export const size = 8.5,
	line = 11,
	padding = 3;
type Column = ReportColumn & { x: number };
export type ReportArea = { margin: number; width: number; top: number; bottom: number };
export interface TableSurface {
	fonts: FontPair<TextMeasure>;
	newPage(): void;
	heading(text: string, y: number): void;
	empty(y: number): void;
	row(columns: Column[], cells: string[][], y: number, height: number, bold: boolean): void;
}

function placeColumns(table: ReportTable, area: ReportArea) {
	const total = table.columns.reduce((sum, c) => sum + c.width, 0);
	let x = area.margin;
	return table.columns.map((column) => {
		const width = (column.width / total) * area.width;
		const placed = { ...column, x, width };
		x += width;
		return placed;
	});
}

const lineCount = (lines: string[][]) => Math.max(1, ...lines.map((cell) => cell.length));
const rowHeight = (lines: string[][]) => lineCount(lines) * line + 2 * padding;

function prepareTable(table: ReportTable, area: ReportArea, fonts: TableSurface['fonts']) {
	const columns = placeColumns(table, area);
	const cells = (row: string[], font: TextMeasure) =>
		columns.map((column, i) => wrap(row[i] ?? '', font, size, column.width - 2 * padding));
	const labels = cells(
		columns.map((c) => c.label),
		fonts.bold,
	);
	const heading = table.heading ? wrap(table.heading, fonts.bold, 11, area.width) : [];
	const height = (heading.length ? heading.length * 13 + 7 : 0) + rowHeight(labels);
	return { columns, cells, labels, heading, height };
}

const emptyHeight = 20,
	minimumRow = line + 2 * padding;

class TableCursor {
	readonly #table: ReportTable;
	readonly #layout: ReturnType<typeof prepareTable>;
	readonly #area: ReportArea;
	readonly #surface: TableSurface;
	readonly #capacity: number;
	#y: number;

	constructor(table: ReportTable, area: ReportArea, surface: TableSurface, y: number) {
		this.#table = table;
		this.#layout = prepareTable(table, area, surface.fonts);
		this.#area = area;
		this.#surface = surface;
		this.#y = y;
		this.#capacity = area.top - this.#layout.height - area.bottom;
		const minimum = table.rows.length ? minimumRow : emptyHeight;
		if (this.#capacity < minimum) throw new RangeError('Report header exceeds the printable area');
	}

	#draw(lines: string[][], bold: boolean) {
		const height = rowHeight(lines);
		this.#surface.row(this.#layout.columns, lines, this.#y, height, bold);
		this.#y -= height;
	}

	#header(startPage: boolean) {
		if (startPage) {
			this.#surface.newPage();
			this.#y = this.#area.top;
		}
		const { heading, labels } = this.#layout;
		for (const text of heading) {
			this.#surface.heading(text, this.#y - 13);
			this.#y -= 13;
		}
		if (heading.length) this.#y -= 7;
		this.#draw(labels, true);
	}

	/** A fitting row moves as a unit. Longer rows and totals continue below a repeated header. */
	#place(lines: string[][], bold: boolean) {
		const bottom = this.#area.bottom;
		if (rowHeight(lines) <= this.#capacity) {
			if (this.#y - rowHeight(lines) < bottom) this.#header(true);
			this.#draw(lines, bold);
			return;
		}
		const length = lineCount(lines);
		for (let offset = 0; offset < length;) {
			if (this.#y - bottom < minimumRow) this.#header(true);
			const count = Math.floor((this.#y - bottom - 2 * padding) / line);
			this.#draw(
				lines.map((cell) => cell.slice(offset, offset + count)),
				bold,
			);
			offset += count;
		}
	}

	write(firstTable: boolean) {
		const table = this.#table;
		const { cells, height } = this.#layout;
		const { regular, bold } = this.#surface.fonts;
		const first = table.rows.length ? cells(table.rows[0], regular) : null;
		const firstHeight = first ? rowHeight(first) : emptyHeight;
		const required = firstHeight <= this.#capacity ? firstHeight : minimumRow;
		const needsPage = table.newPage || this.#y - height - required < this.#area.bottom;
		this.#header(!firstTable && needsPage);
		if (first) this.#place(first, false);
		else {
			this.#surface.empty(this.#y - 13);
			this.#y -= emptyHeight;
		}
		for (let i = 1; i < table.rows.length; i++) this.#place(cells(table.rows[i], regular), false);
		if (table.total) this.#place(cells(table.total, bold), true);
		return this.#y;
	}
}

export function flowTables(tables: readonly ReportTable[], area: ReportArea, surface: TableSurface) {
	let y = area.top;
	for (const [index, table] of tables.entries()) {
		const cursor = new TableCursor(table, area, surface, y);
		y = cursor.write(index === 0) - 14;
	}
}
