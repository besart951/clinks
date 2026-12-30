import type { InvoiceLine } from '@clinks/domain/invoices';
import { ink, margin, mm, muted, pageWidth, rule, wrap, type Writer } from './layout.ts';
import { lineNet } from '@clinks/domain/money';
import { drawPositions, type PositionWriter } from './position-table.ts';
import type { PdfReclaim, ReclaimLabels } from './reclaim-input.ts';
import type { Formatters } from './formatting.ts';
type PartyWriter = Pick<Writer, 'fonts' | 'y' | 'ensure' | 'gap'> & {
	readonly page: Pick<Writer['page'], 'drawRectangle' | 'drawText'>;
};
type Format = Pick<Formatters, 'date' | 'money' | 'quantity'>;
function party(value: { name: string; gln: string; zsr: string }) {
	return [value.name, `GLN ${value.gln}`, ...(value.zsr ? [`ZSR ${value.zsr}`] : [])].join('\n');
}

/** The parties as a grid of two boxed columns: who bills and treats, and who is treated and insured. */
export function drawReclaimParties(writer: PartyWriter, reclaim: PdfReclaim, label: ReclaimLabels) {
	const left: [string, string][] = [
		[label.biller, party(reclaim.biller)],
		[label.provider, party(reclaim.provider)],
		[label.billingMode, reclaim.billingMode],
		[label.law, reclaim.law],
		[label.reason, reclaim.reason],
		[label.period, reclaim.period],
		[label.canton, reclaim.canton],
	];
	const right: [string, string][] = [
		[label.patient, [reclaim.patient.name, ...reclaim.patient.address].join('\n')],
		[label.birthdate, reclaim.patient.birthdate],
		[label.ahv, reclaim.patient.ahv || '–'],
		[label.insuredId, reclaim.patient.insuredId || '–'],
		[label.insurer, reclaim.insurer || '–'],
		[label.referrer, reclaim.referrer || '–'],
		[label.diagnosis, reclaim.diagnosis || '–'],
	];
	const size = 8.5;
	const leading = 10.5;
	const half = (pageWidth - 2 * margin - 6 * mm) / 2;
	const valueWidth = half - 31 * mm;
	const linesOf = (value: string) => wrap(value, writer.fonts.regular, size, valueWidth);
	const height = (rows: [string, string][]) =>
		rows.reduce((total, [, value]) => total + 3 + linesOf(value).length * leading, 8);
	const boxHeight = Math.max(height(left), height(right));
	writer.ensure(boxHeight + 4 * mm);
	const top = writer.y;
	for (const [rows, x] of [
		[left, margin],
		[right, margin + half + 6 * mm],
	] as const) {
		writer.page.drawRectangle({
			x,
			y: top - boxHeight,
			width: half,
			height: boxHeight,
			borderColor: rule,
			borderWidth: 0.6,
		});
		let y = top - 4;
		for (const [name, value] of rows) {
			writer.page.drawText(name, { x: x + 3 * mm, y: y - 8, size: 7.5, font: writer.fonts.regular, color: muted });
			const lines = linesOf(value);
			lines.forEach((line, index) =>
				writer.page.drawText(line, {
					x: x + 28 * mm,
					y: y - 8 - index * leading,
					size,
					font: writer.fonts.regular,
					color: ink,
				}),
			);
			y -= 3 + lines.length * leading;
		}
	}
	writer.y = top - boxHeight - 4 * mm;
}

const columns = {
	date: margin,
	tariff: margin + 20 * mm,
	code: margin + 31 * mm,
	description: margin + 44 * mm,
	quantity: 135 * mm,
	points: 150 * mm,
	pointValue: 168 * mm,
	amount: pageWidth - margin,
};

/** The services, one per row, with date, tariff, code, points, point value and amount. */
export function drawReclaimLines(
	writer: PositionWriter,
	lines: readonly InvoiceLine[],
	label: ReclaimLabels,
	format: Format,
) {
	drawPositions(writer, lines, {
		labelSize: 8,
		fontSize: 8.5,
		baseline: 9,
		lineHeight: 11,
		before: [
			{ label: label.date, x: columns.date, value: (line) => (line.date ? format.date(line.date) : '') },
			{ label: label.tariff, x: columns.tariff, value: (line) => line.tariff ?? '' },
			{ label: label.code, x: columns.code, value: (line) => line.code ?? '' },
		],
		description: {
			label: label.description,
			x: columns.description,
			width: columns.quantity - columns.description - 12 * mm,
		},
		after: [
			{ label: label.quantity, x: columns.quantity, value: (line) => format.quantity(line.quantity) },
			{
				label: label.points,
				x: columns.points,
				value: (line) => (line.points === undefined ? '' : format.quantity(line.points)),
			},
			{
				label: label.pointValue,
				x: columns.pointValue,
				value: (line) => (line.pointValue === undefined ? '' : (line.pointValue / 1000).toFixed(2)),
			},
			{ label: label.amount, x: columns.amount, value: (line) => format.money(lineNet(line)) },
		],
	});
}
