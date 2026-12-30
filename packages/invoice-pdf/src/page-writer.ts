import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { ink, margin, mm, muted, pageHeight, pageWidth, wrap, type TextWriter, type Fonts } from './layout.ts';

/** Writes top to bottom, wrapping text and starting a new page when the next block does not fit. */
export class PageWriter implements TextWriter {
	readonly #doc: PDFDocument;
	readonly fonts: Fonts;
	page: PDFPage;
	y = pageHeight - margin;

	constructor(doc: PDFDocument, fonts: Fonts) {
		this.#doc = doc;
		this.fonts = fonts;
		this.page = doc.addPage([pageWidth, pageHeight]);
	}

	ensure(height: number) {
		if (this.y - height < margin + 8 * mm) this.newPage();
	}

	newPage() {
		this.page = this.#doc.addPage([pageWidth, pageHeight]);
		this.y = pageHeight - margin;
	}

	gap(height: number) {
		this.y -= height;
	}

	text(
		value: string,
		options: { font?: PDFFont; size?: number; color?: ReturnType<typeof rgb>; x?: number; align?: 'right' } = {},
	) {
		const font = options.font ?? this.fonts.regular;
		const size = options.size ?? 10;
		this.ensure(size * 1.4);
		const width = font.widthOfTextAtSize(value, size);
		const x = options.align === 'right' ? (options.x ?? pageWidth - margin) - width : (options.x ?? margin);
		this.page.drawText(value, { x, y: this.y - size, font, size, color: options.color ?? ink });
		this.y -= size * 1.4;
	}

	paragraph(value: string, options: { size?: number; color?: ReturnType<typeof rgb>; width?: number } = {}) {
		const size = options.size ?? 10;
		for (const line of wrap(value, this.fonts.regular, size, options.width ?? pageWidth - 2 * margin))
			this.text(line, { size, color: options.color });
	}

	/** Room at the foot of the last page, `gap` below the content, on a new page when the content left none. */
	reserve(height: number, gap = margin): PDFPage {
		if (this.y - height < gap) this.newPage();
		return this.page;
	}

	numberPages(text: (page: number, count: number) => string) {
		const pages = this.#doc.getPages();
		if (pages.length < 2) return;
		pages.forEach((page, index) => {
			const value = text(index + 1, pages.length);
			const width = this.fonts.regular.widthOfTextAtSize(value, 8);
			page.drawText(value, {
				x: pageWidth - margin - width,
				y: pageHeight - 12 * mm,
				size: 8,
				font: this.fonts.regular,
				color: muted,
			});
		});
	}
}
