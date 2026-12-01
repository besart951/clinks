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
		if (this.y - height < this.bottom) this.nextPage();
	}
	paragraph(runs: Run[], size: number, indent: number, align: unknown) {
		for (const line of wrap(runs, size, this.contentWidth - indent)) {
			this.reserve(size * 1.42);
			const gap = this.contentWidth - indent - line.width;
			drawLine(
				this.page,
				line,
				this.margin + indent + (align === 'center' ? gap / 2 : align === 'right' ? gap : 0),
				this.y - size,
				size,
			);
			this.y -= size * 1.42;
		}
		this.y -= 4;
	}
}
