import { type PDFDocument, PageSizes, degrees } from 'pdf-lib';
import type { ContractEditorPdfInput } from './model.ts';
import { type Fonts, wrap, drawLine, gray } from './typography.ts';
import { PageFlow } from './page-flow.ts';
import { labels } from './labels.ts';

/** Measure the header once. Page numbers and watermarks need the final page count. */
export async function editorPages(
	doc: PDFDocument,
	fonts: Fonts,
	input: Pick<ContractEditorPdfInput, 'layout' | 'locale' | 'draft'>,
) {
	const t = labels(input.locale);
	const [width, height] = PageSizes.A4,
		margin = input.layout?.margin ?? 48;
	if (!Number.isFinite(margin) || margin < 18 || margin > 140) throw new Error('error.ws.contract_field_overflow');
	const contentWidth = width - 2 * margin,
		logo = input.layout?.logo,
		headerImage = logo
			? await (logo.format === 'jpeg' ? doc.embedJpg(logo.bytes) : doc.embedPng(logo.bytes))
			: undefined;
	const header = input.layout?.header;
	const headerLines = header
		? wrap([{ text: header, font: fonts.bold }], 9, contentWidth - (headerImage ? 62 : 0))
		: [];
	const top = height - margin - Math.max(headerImage ? 32 : 0, headerLines.length * 12 + (header ? 8 : 0)),
		bottom = margin;
	if (top - bottom < 100) throw new Error('error.ws.contract_field_overflow');
	const flow = new PageFlow(doc, fonts, { margin, top, bottom, contentWidth });

	function decorate() {
		const pages = doc.getPages();
		pages.forEach((p, i) => {
			if (headerImage) {
				const img = headerImage.scaleToFit(54, 25);
				p.drawImage(headerImage, { x: margin, y: height - margin - img.height, ...img });
			}
			headerLines.forEach((line, j) =>
				drawLine(p, line, margin + (headerImage ? 62 : 0), height - margin - 9 - 12 * j, 9),
			);
			if (input.layout?.footer !== false) {
				const footer = t('ui.ws.pdf.page', { page: i + 1, count: pages.length });
				p.drawText(footer, {
					x: width - margin - fonts.regular.widthOfTextAtSize(footer, 9),
					y: margin * 0.47,
					font: fonts.regular,
					size: 9,
					color: gray,
				});
			}
			if (input.draft)
				p.drawText(t('ui.ws.contract_draft_mark'), {
					x: width * 0.17,
					y: height * 0.34,
					rotate: degrees(38),
					font: fonts.bold,
					size: 36,
					opacity: 0.12,
				});
		});
	}
	return { flow, decorate };
}
