import { PageSizes, type PDFDocument, type PDFPage } from 'pdf-lib';
import { wrap, drawLine, type Fonts, type Run } from './typography.ts';
export class PageFlow {
	page: PDFPage;
	y: number;
	readonly doc: PDFDocument;
	readonly fonts: Fonts;
	readonly margin: number;
	readonly bottom: number;
	readonly top: number;
	readonly contentWidth: number;
	constructor(
		doc: PDFDocument,
		fonts: Fonts,
		layout: { margin: number; top: number; bottom: number; contentWidth: number },
	) {
		this.doc = doc;
		this.fonts = fonts;
		this.margin = layout.margin;
		this.top = layout.top;
		this.bottom = layout.bottom;
		this.contentWidth = layout.contentWidth;
		this.page = doc.addPage(PageSizes.A4);
		this.y = this.top;
	}
	nextPage() {
		this.page = this.doc.addPage(PageSizes.A4);
		this.y = this.top;
	}
	reserve(height: number) {
		if (height > this.top - this.bottom) throw new Error('error.ws.contract_field_overflow');
		if (this.y - height < this.bottom) this.nextPage();
	}
	paragraph(runs: Run[], size: number, indent: number, align: unknown, keepWithNext = 0) {
		const lines = wrap(runs, size, this.contentWidth - indent);
		const lineHeight = size * 1.42;
		const spaceAfter = 4;
		// Ordinary prose flows across pages. A label and the field following it must fit together.
		if (keepWithNext) this.reserve(lines.length * lineHeight + spaceAfter + keepWithNext);
		for (const line of lines) {
			this.reserve(lineHeight);
			const gap = this.contentWidth - indent - line.width;
			drawLine(
				this.page,
				line,
				this.margin + indent + (align === 'center' ? gap / 2 : align === 'right' ? gap : 0),
				this.y - size,
				size,
			);
			this.y -= lineHeight;
		}
		this.y -= spaceAfter;
	}
}
