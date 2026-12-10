import { rgb, type PDFFont, type PDFPage } from 'pdf-lib';

/** The A4 page every invoice PDF is set on, and its colours. */
export const mm = 72 / 25.4;
export const pageWidth = 210 * mm;
export const pageHeight = 297 * mm;
export const margin = 20 * mm;
export const ink = rgb(0.09, 0.09, 0.11);
export const muted = rgb(0.4, 0.4, 0.44);
export const rule = rgb(0.8, 0.8, 0.84);

export type Fonts = { regular: PDFFont; bold: PDFFont };

/** What a section needs of the page writer: the page, the fonts, the cursor and a page break. */
export interface Writer {
	readonly fonts: Fonts;
	page: PDFPage;
	y: number;
	ensure(height: number): void;
	newPage(): void;
	gap(height: number): void;
	text(value: string, options?: { font?: PDFFont; size?: number; x?: number; align?: 'right' }): void;
}

/** Text broken into lines that fit a width; a single long word stays on its own line. */
export function wrap(value: string, font: PDFFont, size: number, width: number): string[] {
	const lines: string[] = [];
	for (const paragraph of value.split(/\r?\n/)) {
		let line = '';
		for (const word of paragraph.split(/\s+/).filter(Boolean)) {
			const next = line ? `${line} ${word}` : word;
			if (font.widthOfTextAtSize(next, size) <= width || !line) line = next;
			else {
				lines.push(line);
				line = word;
			}
		}
		lines.push(line);
	}
	return lines;
}
