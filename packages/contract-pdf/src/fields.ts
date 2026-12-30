import {
	type PDFPage,
	moveTo,
	appendBezierCurve,
	stroke,
	setLineWidth,
	setLineCap,
	setLineJoin,
	LineCapStyle,
	LineJoinStyle,
	pushGraphicsState,
	popGraphicsState,
} from 'pdf-lib';
import type { ContractFieldDefinition, VectorSignatureStrokes } from '@clinks/domain/contracts';
import { type Fonts, ink, lineColor, wrap, drawLine } from './typography.ts';
import type { ContractPdfInput } from './model.ts';
export type Box = { x: number; y: number; width: number; height: number };
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
function drawInk(page: PDFPage, signature: VectorSignatureStrokes, box: Box) {
	const w = Math.min(box.width, box.height * 3),
		h = w / 3;
	for (const samples of signature.strokes) {
		if (!samples.length) continue;
		const points = samples.map((p) => {
			if (!(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)) throw new RangeError('Invalid signature coordinate');
			return { x: box.x + p.x * w, y: box.y + (1 - p.y) * h };
		});
		const first = points[0];
		if (points.length === 1) {
			page.drawCircle({ ...first, size: 0.65, color: ink });
			continue;
		}
		page.pushOperators(
			pushGraphicsState(),
			setLineWidth(Math.min(1.6, h * 0.035)),
			setLineCap(LineCapStyle.Round),
			setLineJoin(LineJoinStyle.Round),
			moveTo(first.x, first.y),
		);
		for (let i = 1; i < points.length; i++) {
			const a = points[i - 1],
				b = points[i],
				prev = points[i - 2] ?? a,
				next = points[i + 1] ?? b;
			page.pushOperators(
				appendBezierCurve(
					clamp(a.x + (b.x - prev.x) / 6, box.x, box.x + w),
					clamp(a.y + (b.y - prev.y) / 6, box.y, box.y + h),
					clamp(b.x - (next.x - a.x) / 6, box.x, box.x + w),
					clamp(b.y - (next.y - a.y) / 6, box.y, box.y + h),
					b.x,
					b.y,
				),
			);
		}
		page.pushOperators(stroke(), popGraphicsState());
	}
}
export function paintField(
	page: PDFPage,
	box: Box,
	field: ContractFieldDefinition,
	input: Pick<ContractPdfInput, 'values' | 'draft' | 'roleLabels'>,
	fonts: Fonts,
) {
	const value = input.values?.[field.id];
	if (value === undefined && !input.draft) return;
	if (typeof value === 'object' && value.kind === 'drawn') {
		drawInk(page, value, box);
		return;
	}
	if (typeof value === 'boolean') {
		const s = Math.min(12, box.height, box.width);
		page.drawRectangle({
			x: box.x,
			y: box.y + (box.height - s) / 2,
			width: s,
			height: s,
			borderWidth: 0.8,
			borderColor: ink,
		});
		if (value) {
			const y = box.y + (box.height - s) / 2;
			const a = { x: box.x + s * 0.12, y: y + s * 0.5 },
				b = { x: box.x + s * 0.4, y: y + s * 0.2 },
				c = { x: box.x + s * 0.9, y: y + s * 0.85 };
			page.drawLine({ start: a, end: b, thickness: 1.3, color: ink });
			page.drawLine({ start: b, end: c, thickness: 1.3, color: ink });
		}
		if (box.width > s + 12 && field.label)
			paintText(field.label, false, { ...box, x: box.x + s + 4, width: box.width - s - 4 });
		return;
	}
	if (value === undefined) page.drawRectangle({ ...box, borderWidth: 0.6, borderColor: lineColor });
	const typed = typeof value === 'object';
	const text =
		value === undefined
			? field.label + ' · ' + (input.roleLabels?.[field.roleKey] ?? field.roleKey)
			: typed
				? value.name
				: value;
	paintText(text, typed, box);
	function paintText(text: string, handwriting: boolean, area: Box) {
		const font = handwriting ? fonts.handwriting : fonts.regular;
		let size = Math.min(handwriting ? 28 : 11, area.height * 0.7);
		const width = Math.max(1, area.width - 4);
		let lines = wrap([{ text, font }], size, width);
		while (size > 3 && lines.length * size * 1.25 > area.height) {
			size = Math.max(3, size * 0.88);
			lines = wrap([{ text, font }], size, width);
		}
		if (lines.length * size * 1.25 > area.height + 0.01) throw new Error('error.ws.contract_field_overflow');
		lines.forEach((l, i) => drawLine(page, l, area.x + 2, area.y + area.height - size - i * size * 1.25, size));
	}
}
