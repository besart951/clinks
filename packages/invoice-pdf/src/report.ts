import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { PdfAssets } from './render.ts';

/** A column of a report table; `width` is a share of the table's width. */
export interface ReportColumn {
	label: string;
	width: number;
	align?: 'left' | 'right';
}

/** One table; `newPage` starts it on a page of its own (a tour plan per person, a plan per client). */
export interface ReportTable {
	heading?: string;
	columns: ReportColumn[];
	/** Cells may hold several lines (`\n`); long text wraps within the column. */
	rows: string[][];
	/** A bold last row, e.g. the hours in total. */
	total?: string[];
	newPage?: boolean;
}

/** A printout made of tables: plans, lists and evaluations, on A4. */
export interface ReportDocument {
	organisation: string;
	title: string;
	subtitle: string;
	/** A line under the subtitle, e.g. that a week is not released yet. */
	note?: string;
	landscape: boolean;
	tables: ReportTable[];
	/** Shown instead of a table without rows. */
	empty: string;
	/** «Gedruckt am …» and «Seite 1 von 3», already translated. */
	printed: string;
	page: (page: number, pages: number) => string;
}

const mm = 72 / 25.4;
const margin = 14 * mm;
const size = 8.5;
const line = 11;
const padding = 3;
const ink = rgb(0.1, 0.1, 0.12);
const muted = rgb(0.42, 0.42, 0.46);
const rule = rgb(0.86, 0.86, 0.88);
const shade = rgb(0.96, 0.96, 0.97);

/** Splits text into lines that fit `width`, at spaces where possible. */
export function wrap(text: string, font: PDFFont, fontSize: number, width: number): string[] {
	const lines: string[] = [];
	for (const paragraph of text.split('\n')) {
		let current = '';
		for (const word of paragraph.split(' ')) {
			const next = current ? `${current} ${word}` : word;
			if (font.widthOfTextAtSize(next, fontSize) <= width) {
				current = next;
				continue;
			}
			if (current) lines.push(current);
			// A word longer than the column is cut to fit.
			let rest = word;
			while (font.widthOfTextAtSize(rest, fontSize) > width && rest.length > 1) {
				let cut = rest.length - 1;
				while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), fontSize) > width) cut--;
				lines.push(rest.slice(0, cut));
				rest = rest.slice(cut);
			}
			current = rest;
		}
		lines.push(current);
	}
	return lines;
}

/** Renders the report as a PDF: a header on every page, tables whose header row repeats after a page break. */
export async function renderReport(report: ReportDocument, assets: Pick<PdfAssets, 'regular' | 'bold'>) {
	const pdf = await PDFDocument.create();
	pdf.registerFontkit(fontkit);
	const regular = await pdf.embedFont(assets.regular, { subset: true });
	const bold = await pdf.embedFont(assets.bold, { subset: true });
	pdf.setTitle(`${report.title} – ${report.subtitle}`);
	pdf.setCreator('CLinks');
	const [pageWidth, pageHeight] = report.landscape ? [297 * mm, 210 * mm] : [210 * mm, 297 * mm];
	const contentWidth = pageWidth - 2 * margin;
	let page: PDFPage;
	let y = 0;

	const newPage = () => {
		page = pdf.addPage([pageWidth, pageHeight]);
		y = pageHeight - margin;
		page.drawText(report.organisation, { x: margin, y: y - 9, size: 9, font: regular, color: muted });
		page.drawText(report.title, { x: margin, y: y - 26, size: 15, font: bold, color: ink });
		page.drawText(report.subtitle, { x: margin, y: y - 41, size: 10, font: regular, color: ink });
		y -= 48;
		if (report.note) {
			page.drawText(report.note, { x: margin, y: y - 9, size: 8.5, font: bold, color: rgb(0.7, 0.35, 0) });
			y -= 14;
		}
		y -= 8;
	};

	const columnsOf = (table: ReportTable) => {
		const total = table.columns.reduce((sum, column) => sum + column.width, 0);
		let x = margin;
		return table.columns.map((column) => {
			const width = (column.width / total) * contentWidth;
			const placed = { ...column, x, width };
			x += width;
			return placed;
		});
	};

	const cellLines = (table: ReportTable, cells: string[], font: PDFFont) =>
		columnsOf(table).map((column, index) => wrap(cells[index] ?? '', font, size, column.width - 2 * padding));

	const drawRow = (table: ReportTable, lines: string[][], font: PDFFont, fill?: ReturnType<typeof rgb>) => {
		const columns = columnsOf(table);
		const height = rowHeight(lines);
		if (fill) page.drawRectangle({ x: margin, y: y - height, width: contentWidth, height, color: fill });
		columns.forEach((column, index) =>
			lines[index].forEach((text, row) => {
				const width = font.widthOfTextAtSize(text, size);
				const x = column.align === 'right' ? column.x + column.width - padding - width : column.x + padding;
				page.drawText(text, { x, y: y - padding - (row + 1) * line + 2.5, size, font, color: ink });
			}),
		);
		y -= height;
		page.drawLine({ start: { x: margin, y }, end: { x: margin + contentWidth, y }, thickness: 0.5, color: rule });
	};

	const lineCount = (lines: string[][]) => Math.max(1, ...lines.map((cell) => cell.length));
	const rowHeight = (lines: string[][]) => lineCount(lines) * line + 2 * padding;
	const bottom = margin + 12;

	newPage();
	const pageTop = y;
	let first = true;
	for (const table of report.tables) {
		const labels = cellLines(
			table,
			table.columns.map((column) => column.label),
			bold,
		);
		const headerHeight = (table.heading ? 20 : 0) + rowHeight(labels);
		const header = () => {
			if (table.heading) {
				page.drawText(table.heading, { x: margin, y: y - 13, size: 11, font: bold, color: ink });
				y -= 20;
			}
			drawRow(table, labels, bold, shade);
		};
		const continueTable = () => {
			newPage();
			header();
		};
		if ((table.newPage && !first) || y - headerHeight - line * 2 < bottom) newPage();
		first = false;
		header();
		if (table.rows.length === 0) {
			page!.drawText(report.empty, { x: margin + padding, y: y - 13, size, font: regular, color: muted });
			y -= 20;
		}
		for (const cells of table.rows) {
			const lines = cellLines(table, cells, regular);
			// Keep a visit together whenever it fits on a fresh page. Split exceptionally long notes by line.
			if (rowHeight(lines) <= pageTop - headerHeight - bottom) {
				if (y - rowHeight(lines) < bottom) continueTable();
				drawRow(table, lines, regular);
				continue;
			}
			let offset = 0;
			while (offset < lineCount(lines)) {
				if (y - bottom < line + 2 * padding) continueTable();
				const count = Math.max(1, Math.floor((y - bottom - 2 * padding) / line));
				drawRow(
					table,
					lines.map((cell) => cell.slice(offset, offset + count)),
					regular,
				);
				offset += count;
			}
		}
		if (table.total) {
			const total = cellLines(table, table.total, bold);
			if (y - rowHeight(total) < bottom) continueTable();
			drawRow(table, total, bold, shade);
		}
		y -= 14;
	}

	const pages = pdf.getPages();
	pages.forEach((each, index) => {
		const text = report.page(index + 1, pages.length);
		each.drawText(report.printed, { x: margin, y: margin - 16, size: 7.5, font: regular, color: muted });
		each.drawText(text, {
			x: pageWidth - margin - regular.widthOfTextAtSize(text, 7.5),
			y: margin - 16,
			size: 7.5,
			font: regular,
			color: muted,
		});
	});
	return pdf.save();
}
