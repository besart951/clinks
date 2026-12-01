import fontkit from '@pdf-lib/fontkit';
import {
	PDFDocument,
	PageSizes,
	rgb,
	type PDFFont,
	type PDFPage,
	pushGraphicsState,
	popGraphicsState,
	setLineWidth,
	setLineCap,
	setLineJoin,
	LineCapStyle,
	LineJoinStyle,
	moveTo,
	lineTo,
	stroke,
} from 'pdf-lib';
import type { PdfAssets } from '@clinks/invoice-pdf/render';

type Label = 'ui.ws.physio.patient' | 'ui.ws.physio_contract.signature' | 'ui.ws.pdf.page' | 'ui.ws.calendar.location';
interface SignaturePoint {
	x: number;
	y: number;
}
interface ContractSignature {
	signerName: string;
	place: string;
	/** An ISO instant from the server. */
	signedAt: string;
	/** Samples from a 3:1 pad, with the origin at its top-left. */
	strokes: readonly (readonly SignaturePoint[])[];
}
export interface PhysioContractPdfInput {
	id: string;
	practice: string;
	patient: string;
	title: string;
	body: string;
	locale?: 'de-CH' | 'en-US';
	t: (key: Label, params?: Record<string, string | number>) => string;
	signature?: ContractSignature;
}

/** The caller can ask for a correction before freezing or signing an unprintable contract. */
export class ContractPdfTextError extends Error {}

const [width, height] = PageSizes.A4;
const margin = 48;
const textWidth = width - 2 * margin;
const ink = rgb(0.09, 0.09, 0.11);
const muted = rgb(0.32, 0.34, 0.36);
const divider = rgb(0.77, 0.78, 0.8);
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Break within an overlong token only on grapheme boundaries. Bound the measured prefix even for unbroken input. */
function* lines(text: string, font: PDFFont, size: number, allowed: ReadonlySet<number>) {
	const normalized = text
		.normalize('NFC')
		.replace(/\r\n?|[\u2028\u2029]/gu, '\n')
		.replace(/\t/g, '    ');
	for (const paragraph of normalized.split('\n')) {
		for (const character of paragraph) {
			const point = character.codePointAt(0)!;
			if (/\p{Cc}|\p{Cf}/u.test(character) || !allowed.has(point)) {
				throw new ContractPdfTextError('Unsupported character in contract');
			}
		}
		if (!paragraph) {
			yield '';
			continue;
		}
		const parts = Array.from(graphemes.segment(paragraph), (item) => item.segment);
		let start = 0;
		while (start < parts.length) {
			const remaining = parts.length - start;
			const fits = (length: number) =>
				font.widthOfTextAtSize(parts.slice(start, start + length).join(''), size) <= textWidth;
			let limit = Math.min(64, remaining);
			while (limit < remaining && fits(limit)) limit = Math.min(limit * 2, remaining);
			let end = limit;
			if (!fits(end)) {
				let lo = 1,
					hi = limit;
				while (lo < hi) {
					const middle = Math.ceil((lo + hi) / 2);
					if (fits(middle)) lo = middle;
					else hi = middle - 1;
				}
				end = lo;
			}
			let next = start + end;
			if (next < parts.length) {
				for (let i = next; i > start; i--) {
					if (parts[i] === ' ') {
						next = i;
						break;
					}
				}
			}
			yield parts.slice(start, next).join('');
			start = next;
			if (parts[start] === ' ') start++;
		}
	}
}

function drawSignature(page: PDFPage, signature: ContractSignature, top: number) {
	const padWidth = Math.min(270, textWidth);
	const padHeight = padWidth / 3;
	const point = (p: SignaturePoint) => {
		if (!(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)) throw new RangeError('Invalid signature coordinate');
		return { x: margin + p.x * padWidth, y: top - p.y * padHeight };
	};
	for (const path of signature.strokes) {
		if (path.length === 0) continue;
		const first = point(path[0]);
		if (path.length === 1) {
			page.drawCircle({ ...first, size: 0.8, color: ink });
			continue;
		}
		page.pushOperators(
			pushGraphicsState(),
			setLineWidth(1.6),
			setLineCap(LineCapStyle.Round),
			setLineJoin(LineJoinStyle.Round),
			moveTo(first.x, first.y),
		);
		for (const sample of path.slice(1)) {
			const p = point(sample);
			page.pushOperators(lineTo(p.x, p.y));
		}
		page.pushOperators(stroke(), popGraphicsState());
	}
	page.drawLine({
		start: { x: margin, y: top - padHeight - 2 },
		end: { x: margin + padWidth, y: top - padHeight - 2 },
		thickness: 0.6,
		color: divider,
	});
}

/** Render the frozen patient-facing text, optionally with the acceptance and handwritten strokes embedded as vectors. */
export async function renderPhysioContract(input: PhysioContractPdfInput, assets: Pick<PdfAssets, 'regular' | 'bold'>) {
	const doc = await PDFDocument.create({ updateMetadata: false });
	doc.registerFontkit(fontkit);
	const regular = await doc.embedFont(assets.regular, { subset: true });
	const bold = await doc.embedFont(assets.bold, { subset: true });
	const coverage = new Map([regular, bold].map((font) => [font, new Set(font.getCharacterSet())]));
	doc.setTitle(input.title);
	doc.setAuthor(input.practice);
	doc.setCreator('CLinks');
	doc.setSubject(input.id);
	const locale = input.locale ?? 'de-CH';
	doc.setLanguage(locale);
	let page = doc.addPage(PageSizes.A4);
	let y = height - margin;
	function reserve(space: number) {
		if (y - space >= margin) return;
		page = doc.addPage(PageSizes.A4);
		y = height - margin;
	}
	function write(text: string, font: PDFFont, size: number) {
		for (const line of lines(text, font, size, coverage.get(font)!)) {
			const step = size * 1.4;
			reserve(step);
			if (line.length) page.drawText(line, { x: margin, y: y - size, font, size, color: ink });
			y -= step;
		}
	}
	write(input.practice, bold, 11);
	y -= 12;
	write(input.title, bold, 18);
	y -= 8;
	write(input.t('ui.ws.physio.patient') + ': ' + input.patient, regular, 11);
	y -= 18;
	write(input.body, regular, 11);
	if (input.signature) {
		const signature = input.signature;
		const signedAt = new Date(signature.signedAt);
		doc.setCreationDate(signedAt);
		doc.setModificationDate(signedAt);
		const timestamp = new Intl.DateTimeFormat(locale, {
			timeZone: 'Europe/Zurich',
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit',
			timeZoneName: 'shortOffset',
		}).format(signedAt);
		const details = [signature.signerName, input.t('ui.ws.calendar.location') + ': ' + signature.place, timestamp];
		const detailHeight = details.reduce(
			(sum, value) => sum + Array.from(lines(value, regular, 11, coverage.get(regular)!)).length * 15.4,
			0,
		);
		reserve(153 + detailHeight);
		y -= 16;
		write(input.t('ui.ws.physio_contract.signature'), bold, 13);
		y -= 8;
		drawSignature(page, signature, y);
		y -= 103;
		for (const value of details) write(value, regular, 11);
	}

	const pages = doc.getPages();
	pages.forEach((each, i) => {
		const footer = input.t('ui.ws.pdf.page', { page: i + 1, count: pages.length });
		each.drawLine({ start: { x: margin, y: 36 }, end: { x: width - margin, y: 36 }, thickness: 0.5, color: divider });
		each.drawText(input.id, { x: margin, y: 22, font: regular, size: 8, color: muted });
		each.drawText(footer, {
			x: width - margin - regular.widthOfTextAtSize(footer, 8),
			y: 22,
			font: regular,
			size: 8,
			color: muted,
		});
	});
	return doc.save();
}
