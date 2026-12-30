import { drawPositions, type PositionWriter } from './position-table.ts';
import { type InvoiceTotals, lineNet } from '@clinks/domain/money';
import { ink, margin, mm, muted, pageWidth, rule, type Writer } from './layout.ts';
import { type Formatters, type Label } from './formatting.ts';
import { type InvoicePdfInput } from './input.ts';

const columns = { quantity: 128 * mm, price: 152 * mm, vat: 170 * mm, amount: pageWidth - margin };

export function drawLines(
	writer: PositionWriter,
	items: InvoicePdfInput['invoice']['lines'],
	label: Label,
	format: Formatters,
) {
	drawPositions(writer, items, {
		labelSize: 8.5,
		fontSize: 9.5,
		baseline: 9.5,
		lineHeight: 13,
		before: [],
		description: { label: label('position'), x: margin, width: columns.quantity - margin - 22 * mm },
		after: [
			{ label: label('quantity'), x: columns.quantity, value: (line) => format.quantity(line.quantity) },
			{ label: label('unitPrice'), x: columns.price, value: (line) => format.money(line.unitPrice) },
			{ label: label('vat'), x: columns.vat, value: (line) => format.percent(line.vatRate) },
			{ label: label('amount'), x: columns.amount, value: (line) => format.money(lineNet(line)) },
		],
	});
}

export function drawTotals(writer: Writer, totals: InvoiceTotals, label: Label, format: Formatters) {
	const left = 120 * mm;
	const rows: [string, string, boolean][] = [[label('net'), format.money(totals.net), false]];
	for (const share of totals.shares.filter((share) => share.rate > 0))
		rows.push([
			label('vatOn', { rate: format.percent(share.rate), net: format.money(share.net) }),
			format.money(share.vat),
			false,
		]);
	rows.push([label('total'), format.money(totals.gross), true]);
	writer.ensure(rows.length * 14 + 10);
	const fonts = writer.fonts;
	for (const [name, value, strong] of rows) {
		const font = strong ? fonts.bold : fonts.regular;
		if (strong)
			writer.page.drawLine({
				start: { x: left, y: writer.y },
				end: { x: pageWidth - margin, y: writer.y },
				thickness: 0.6,
				color: rule,
			});
		writer.page.drawText(name, { x: left, y: writer.y - 11, size: 9.5, font, color: strong ? ink : muted });
		writer.page.drawText(value, {
			x: pageWidth - margin - font.widthOfTextAtSize(value, 9.5),
			y: writer.y - 11,
			size: 9.5,
			font,
			color: ink,
		});
		writer.y -= 15;
	}
	writer.gap(5 * mm);
}
