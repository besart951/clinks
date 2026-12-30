import { embedFonts } from './embed.ts';
import { PDFDocument, type PDFFont, rgb } from 'pdf-lib';
import type { FontBytes, FontPair } from './assets.ts';
import { a4, mm } from './units.ts';
import type { ReportDocument } from './report-input.ts';
import { flowTables, line, padding, size, type TableSurface } from './report-table.ts';

export type { ReportDocument, ReportColumn, ReportTable } from './report-input.ts';

const margin = 14 * mm;
const ink = rgb(0.1, 0.1, 0.12);
const muted = rgb(0.42, 0.42, 0.46);
const rule = rgb(0.86, 0.86, 0.88);
const shade = rgb(0.96, 0.96, 0.97);

function drawTables(
	pdf: PDFDocument,
	report: ReportDocument,
	fonts: FontPair<PDFFont>,
	pageWidth: number,
	pageHeight: number,
) {
	const { regular, bold } = fonts;
	const contentWidth = pageWidth - 2 * margin;
	function addPage() {
		const page = pdf.addPage([pageWidth, pageHeight]);
		const y = pageHeight - margin;
		page.drawText(report.organisation, { x: margin, y: y - 9, size: 9, font: regular, color: muted });
		page.drawText(report.title, { x: margin, y: y - 26, size: 15, font: bold, color: ink });
		page.drawText(report.subtitle, { x: margin, y: y - 41, size: 10, font: regular, color: ink });

		if (report.note)
			page.drawText(report.note, { x: margin, y: y - 57, size: 8.5, font: bold, color: rgb(0.7, 0.35, 0) });
		return page;
	}
	let page = addPage();
	const surface: TableSurface = {
		fonts,
		newPage() {
			page = addPage();
		},
		heading(text, y) {
			page.drawText(text, { x: margin, y, size: 11, font: bold, color: ink });
		},
		empty(y) {
			page.drawText(report.empty, { x: margin + padding, y, size, font: regular, color: muted });
		},
		row(columns, lines, y, height, strong) {
			const font = strong ? bold : regular;
			if (strong) page.drawRectangle({ x: margin, y: y - height, width: contentWidth, height, color: shade });
			columns.forEach((column, index) =>
				lines[index].forEach((text, row) => {
					const width = font.widthOfTextAtSize(text, size);
					const x = column.align === 'right' ? column.x + column.width - padding - width : column.x + padding;
					page.drawText(text, { x, y: y - padding - (row + 1) * line + 2.5, size, font, color: ink });
				}),
			);
			y -= height;
			page.drawLine({ start: { x: margin, y }, end: { x: margin + contentWidth, y }, thickness: 0.5, color: rule });
		},
	};
	const top = pageHeight - margin - 56 - (report.note ? 14 : 0);
	flowTables(report.tables, { width: contentWidth, margin, top, bottom: margin + 12 }, surface);
}

/** Renders the report as a PDF: a header on every page, tables whose header row repeats after a page break. */
export async function renderReport(report: ReportDocument, assets: FontBytes) {
	const pdf = await PDFDocument.create();
	const fonts = await embedFonts(pdf, assets);
	const { regular } = fonts;
	pdf.setTitle(`${report.title} – ${report.subtitle}`);
	pdf.setCreator('CLinks');
	const [pageWidth, pageHeight] = report.landscape ? [a4.height, a4.width] : [a4.width, a4.height];

	drawTables(pdf, report, fonts, pageWidth, pageHeight);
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
