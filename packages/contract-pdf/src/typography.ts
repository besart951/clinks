import fontkit from '@pdf-lib/fontkit';
import { type PDFDocument, type PDFFont, type PDFPage, rgb } from 'pdf-lib';
import type { ContractPdfAssets } from './assets.ts';
import type { ContractDocumentNode } from '@clinks/domain/contracts';

export const ink = rgb(0.1, 0.12, 0.14),
	gray = rgb(0.32, 0.35, 0.38),
	lineColor = rgb(0.74, 0.77, 0.8);
export async function fontsFor(doc: PDFDocument, assets: ContractPdfAssets) {
	doc.registerFontkit(fontkit);
	const embed = (bytes: Uint8Array) => doc.embedFont(bytes, { subset: true });
	const [regular, bold, italic, boldItalic, handwriting] = await Promise.all(
		[assets.regular, assets.bold, assets.italic, assets.boldItalic, assets.handwriting].map(embed),
	);
	return { regular, bold, italic, boldItalic, handwriting };
}
export type Fonts = Awaited<ReturnType<typeof fontsFor>>;
export type Run = { text: string; font: PDFFont; underline?: boolean };
const coverage = new WeakMap<PDFFont, Set<number>>();
export function printable(text: string, font: PDFFont) {
	let chars = coverage.get(font);
	if (!chars) {
		chars = new Set(font.getCharacterSet());
		coverage.set(font, chars);
	}
	const normalized = text
		.normalize('NFC')
		.replace(/\r\n?|\u2028|\u2029/g, '\n')
		.replace(/\t/g, '    ');
	for (const c of normalized) {
		if (c !== '\n' && (/[\p{Cc}\p{Cf}]/u.test(c) || !chars.has(c.codePointAt(0)!)))
			throw new Error('error.ws.contract_text_unsupported');
	}
	return normalized;
}
export function inlineRuns(node: ContractDocumentNode, fonts: Fonts, bold = false): Run[] {
	if (node.type === 'hardBreak') return [{ text: '\n', font: fonts.regular }];
	if (node.type === 'text') {
		const marks = node.marks?.map((m) => m.type) ?? [],
			b = bold || marks.includes('bold'),
			i = marks.includes('italic');
		return [
			{
				text: node.text ?? '',
				font: b ? (i ? fonts.boldItalic : fonts.bold) : i ? fonts.italic : fonts.regular,
				underline: marks.includes('underline'),
			},
		];
	}
	return (node.content ?? []).flatMap((n) => inlineRuns(n, fonts, bold));
}
export type Line = { runs: Run[]; width: number };
export function wrap(runs: Run[], size: number, width: number): Line[] {
	const lines: Line[] = [];
	let current: Line = { runs: [], width: 0 };
	const newline = () => {
		lines.push(current);
		current = { runs: [], width: 0 };
	};
	const append = (text: string, run: Run, w: number) => {
		current.runs.push({ ...run, text });
		current.width += w;
	};
	for (const run of runs) {
		const text = printable(run.text, run.font);
		for (const segment of text.match(/\n|[^\S\n]+|[^\s]+/gu) ?? []) {
			if (segment === '\n') {
				newline();
				continue;
			}
			const w = run.font.widthOfTextAtSize(segment, size);
			if (current.runs.length && current.width + w > width) {
				newline();
				if (!segment.trim()) continue;
			}
			if (w <= width) {
				append(segment, run, w);
				continue;
			}
			let part = '',
				partWidth = 0;
			for (const ch of segment) {
				const cw = run.font.widthOfTextAtSize(ch, size);
				if (part && partWidth + cw > width) {
					append(part, run, partWidth);
					newline();
					part = '';
					partWidth = 0;
				}
				part += ch;
				partWidth += cw;
			}
			if (part) append(part, run, partWidth);
		}
	}
	newline();
	return lines;
}
export function drawLine(page: PDFPage, line: Line, x: number, baseline: number, size: number) {
	for (const run of line.runs) {
		const w = run.font.widthOfTextAtSize(run.text, size);
		page.drawText(run.text, { x, y: baseline, font: run.font, size, color: ink });
		if (run.underline)
			page.drawLine({ start: { x, y: baseline - 1 }, end: { x: x + w, y: baseline - 1 }, thickness: 0.55, color: ink });
		x += w;
	}
}
