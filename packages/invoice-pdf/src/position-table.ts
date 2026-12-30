import type { InvoiceLine } from '@clinks/domain/invoices';
import { ink, margin, mm, pageHeight, pageWidth, rule, type Writer } from './layout.ts';
import { wrap } from '@clinks/pdf/text-lines';

export type PositionWriter = Pick<Writer, 'y' | 'fonts' | 'gap' | 'newPage' | 'ensure'> & {
	readonly page: Pick<Writer['page'], 'drawLine' | 'drawText'>;
};

type Column = { label: string; x: number };
type Field = Column & { value: (line: InvoiceLine) => string };
type Format = {
	before: Field[];
	description: Column & { width: number };
	after: Field[];
	labelSize: number;
	fontSize: number;
	baseline: number;
	lineHeight: number;
};

const headerHeight = 14,
	spacing = 4,
	floor = margin + 8 * mm;

function header(writer: PositionWriter, format: Format) {
	const font = writer.fonts.bold;
	const y = writer.y - 9;
	for (const { label, x } of [...format.before, format.description])
		writer.page.drawText(label, { x, y, size: format.labelSize, font, color: ink });
	for (const { label, x } of format.after)
		writer.page.drawText(label, { x: x - font.widthOfTextAtSize(label, 8.5), y, size: 8.5, font, color: ink });
	writer.y -= headerHeight;
	writer.page.drawLine({
		start: { x: margin, y: writer.y + 2 },
		end: { x: pageWidth - margin, y: writer.y + 2 },
		thickness: 0.6,
		color: rule,
	});
}

function drawPart(writer: PositionWriter, format: Format, item: InvoiceLine, lines: string[], first: boolean) {
	const { fontSize: size, lineHeight, description } = format;
	const font = writer.fonts.regular;
	const y = writer.y - format.baseline;
	if (first)
		for (const field of format.before)
			writer.page.drawText(field.value(item), { x: field.x, y, size, font, color: ink });
	lines.forEach((text, index) =>
		writer.page.drawText(text, { x: description.x, y: y - index * lineHeight, size, font, color: ink }),
	);
	if (first)
		for (const field of format.after) {
			const value = field.value(item);
			writer.page.drawText(value, { x: field.x - font.widthOfTextAtSize(value, size), y, size, font, color: ink });
		}
	writer.y -= lines.length * lineHeight + spacing;
}

/** Keep each position together when it fits a page. Continue only the description of an oversized position. */
export function drawPositions(writer: PositionWriter, items: readonly InvoiceLine[], format: Format) {
	const { lineHeight } = format;
	const capacity = pageHeight - margin - floor - headerHeight;
	const nextPage = () => {
		writer.newPage();
		header(writer, format);
	};
	if (!items.length) {
		writer.ensure(headerHeight);
		header(writer, format);
	}
	for (const [index, item] of items.entries()) {
		const text = item.description.replace(/[^\S\r\n]+/gu, ' ');
		const lines = wrap(text, writer.fonts.regular, format.fontSize, format.description.width);
		const height = lines.length * lineHeight + spacing;
		const required = height <= capacity ? height : lineHeight + spacing;
		if (index === 0) {
			writer.ensure(headerHeight + required);
			header(writer, format);
		} else if (writer.y - required < floor) nextPage();

		for (let offset = 0; offset < lines.length;) {
			if (offset) nextPage();
			const count = Math.floor((writer.y - floor - spacing) / lineHeight);
			if (count < 1) throw new RangeError('No space for an invoice line');
			drawPart(writer, format, item, lines.slice(offset, offset + count), offset === 0);
			offset += count;
		}
	}
	writer.gap(3 * mm);
}
