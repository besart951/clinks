import { PDFDocument, PageSizes, degrees } from 'pdf-lib';
import type { ContractDocumentNode, ContractFieldDefinition } from '@clinks/domain/contracts';
import { type ContractPdfAssets } from './assets.ts';
import { type ContractEditorPdfInput } from './model.ts';
import { fontsFor, wrap, inlineRuns, drawLine, gray, lineColor, type Run } from './typography.ts';
import { paintField } from './fields.ts';
import { PageFlow } from './page-flow.ts';
import { drawContractTable } from './table.ts';
import { labels } from './labels.ts';

export async function renderEditorContractPdf(input: ContractEditorPdfInput, assets: ContractPdfAssets) {
	const doc = await PDFDocument.create({ updateMetadata: false });
	doc.setTitle(input.title);
	doc.setLanguage(input.locale);
	const fonts = await fontsFor(doc, assets),
		t = labels(input.locale);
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
	const seen = new Set<string>(),
		fields = new Map(input.fields.map((f) => [f.id, f]));
	function fieldBlock(field: ContractFieldDefinition, indent: number) {
		seen.add(field.id);
		const avail = flow.contentWidth - indent;
		let h = field.type === 'signature' ? 68 : 24;
		const value = input.values?.[field.id];
		if (typeof value === 'string')
			h = Math.max(h, wrap([{ text: value, font: flow.fonts.regular }], 11, avail - 8).length * 14 + 5);
		if (h > flow.top - flow.bottom - 35) throw new Error('error.ws.contract_field_overflow');
		flow.reserve(h + 32);
		flow.paragraph([{ text: field.label, font: flow.fonts.bold }], 9, indent, 'left');
		paintField(
			flow.page,
			{ x: flow.margin + indent, y: flow.y - h, width: avail, height: h },
			field,
			input,
			flow.fonts,
		);
		flow.y -= h + 8;
	}
	function block(n: ContractDocumentNode, indent = 0, marker = '') {
		if (indent > flow.contentWidth - 70) throw new Error('error.ws.contract_field_overflow');
		if (n.type === 'paragraph' || n.type === 'heading') {
			const size = n.type === 'heading' ? ([21, 16, 13][Number(n.attrs?.level ?? 1) - 1] ?? 13) : 11;
			let runs: Run[] = marker ? [{ text: marker, font: flow.fonts.bold }] : [];
			const flush = () => {
				if (runs.length) {
					flow.paragraph(runs, size, indent, n.attrs?.textAlign);
					runs = [];
				}
			};
			for (const child of n.content ?? []) {
				if (child.type === 'contractField') {
					flush();
					block(child, indent);
				} else runs.push(...inlineRuns(child, flow.fonts, n.type === 'heading'));
			}
			if (!runs.length && !n.content?.length) runs = [{ text: '', font: flow.fonts.regular }];
			flush();
		} else if (n.type === 'table') {
			drawContractTable(flow, n, indent);
		} else if (n.type === 'pageBreak') {
			flow.nextPage();
		} else if (n.type === 'horizontalRule') {
			flow.reserve(14);
			flow.page.drawLine({
				start: { x: flow.margin + indent, y: flow.y - 5 },
				end: { x: width - flow.margin, y: flow.y - 5 },
				thickness: 0.8,
				color: lineColor,
			});
			flow.y -= 14;
		} else if (n.type === 'contractField') {
			const field = fields.get(String(n.attrs?.id));
			if (!field) throw new Error('error.ws.contract_field_overflow');
			fieldBlock(field, indent);
		} else if (n.type === 'bulletList' || n.type === 'orderedList') {
			(n.content ?? []).forEach((item, i) =>
				(item.content ?? []).forEach((child, j) =>
					block(
						child,
						indent + 15,
						j ? '' : n.type === 'bulletList' ? '• ' : String(Number(n.attrs?.start ?? 1) + i) + '. ',
					),
				),
			);
		} else {
			for (const child of n.content ?? []) block(child, indent);
		}
	}
	block(input.documentJson);
	for (const field of input.fields) if (!seen.has(field.id)) fieldBlock(field, 0);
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
	return doc.save();
}
