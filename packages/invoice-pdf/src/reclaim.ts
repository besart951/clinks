import { postalLines } from '@clinks/domain/address';
import { mainProvider, type PhysioBillingData } from '@clinks/domain/physio-billing';
import type { InvoiceLine } from '@clinks/domain/invoices';
import { billingModeLabelKeys, reclaimLabelKeys, treatmentReasonLabelKeys, type Translate } from './labels.ts';
import { ink, margin, mm, muted, pageWidth, rule, wrap, type Writer } from './layout.ts';

/** What a Rückforderungsbeleg prints beyond the invoice: the parties of the case and its data. */
export interface PdfReclaim {
	billingMode: string;
	biller: { name: string; gln: string; zsr: string };
	provider: { name: string; gln: string; zsr: string };
	patient: { name: string; address: string[]; birthdate: string; ahv: string; insuredId: string };
	insurer: string;
	law: string;
	reason: string;
	period: string;
	canton: string;
	referrer: string;
	diagnosis: string;
}

/** The labels of the slip, already translated. */
export type ReclaimLabels = Record<
	| 'biller'
	| 'provider'
	| 'patient'
	| 'insurer'
	| 'billingMode'
	| 'law'
	| 'reason'
	| 'period'
	| 'canton'
	| 'referrer'
	| 'diagnosis'
	| 'birthdate'
	| 'ahv'
	| 'insuredId'
	| 'date'
	| 'tariff'
	| 'code'
	| 'description'
	| 'quantity'
	| 'points'
	| 'pointValue'
	| 'amount',
	string
>;

type Format = {
	date: (value: string) => string;
	money: (rappen: number) => string;
	quantity: (value: number) => string;
};

function party(value: { name: string; gln: string; zsr: string }) {
	return [value.name, `GLN ${value.gln}`, ...(value.zsr ? [`ZSR ${value.zsr}`] : [])].join('\n');
}

/** The parties as a grid of two boxed columns: who bills and treats, and who is treated and insured. */
export function drawReclaimParties(writer: Writer, reclaim: PdfReclaim, label: ReclaimLabels) {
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
export function drawReclaimLines(writer: Writer, lines: readonly InvoiceLine[], label: ReclaimLabels, format: Format) {
	const { regular, bold } = writer.fonts;
	const right = (value: string, x: number, y: number, font = regular) =>
		writer.page.drawText(value, { x: x - font.widthOfTextAtSize(value, 8.5), y, size: 8.5, font, color: ink });
	const header = () => {
		writer.ensure(14);
		const y = writer.y - 9;
		for (const key of ['date', 'tariff', 'code', 'description'] as const)
			writer.page.drawText(label[key], { x: columns[key], y, size: 8, font: bold, color: ink });
		for (const key of ['quantity', 'points', 'pointValue', 'amount'] as const) right(label[key], columns[key], y, bold);
		writer.y -= 14;
		writer.page.drawLine({
			start: { x: margin, y: writer.y + 2 },
			end: { x: pageWidth - margin, y: writer.y + 2 },
			thickness: 0.6,
			color: rule,
		});
	};
	header();
	for (const line of lines) {
		const description = wrap(line.description, regular, 8.5, columns.quantity - columns.description - 12 * mm);
		const height = description.length * 11 + 4;
		if (writer.y - height < margin + 8 * mm) {
			writer.newPage();
			header();
		}
		const y = writer.y - 9;
		const cell = (value: string, x: number) =>
			writer.page.drawText(value, { x, y, size: 8.5, font: regular, color: ink });
		cell(line.date ? format.date(line.date) : '', columns.date);
		cell(line.tariff ?? '', columns.tariff);
		cell(line.code ?? '', columns.code);
		description.forEach((text, index) =>
			writer.page.drawText(text, { x: columns.description, y: y - index * 11, size: 8.5, font: regular, color: ink }),
		);
		right(format.quantity(line.quantity), columns.quantity, y);
		right(line.points !== undefined ? format.quantity(line.points) : '', columns.points, y);
		right(line.pointValue !== undefined ? (line.pointValue / 1000).toFixed(2) : '', columns.pointValue, y);
		right(format.money(line.unitPrice * line.quantity), columns.amount, y);
		writer.y -= height;
	}
	writer.gap(3 * mm);
}

/** The slip of a physio invoice: its parties and case, labelled in the workspace's language. */
export function physioReclaim(
	data: PhysioBillingData,
	t: Translate,
	date: (value: string) => string,
): { data: PdfReclaim; labels: ReclaimLabels; title: string } {
	const { invoice, patient, settings } = data;
	const physioCase = invoice.physioCase;
	const provider = mainProvider(data);
	const dates = invoice.lines.flatMap((line) => (line.date ? [line.date] : [])).sort();
	const from = dates[0] ?? invoice.serviceFrom ?? invoice.issueDate;
	const to = dates.at(-1) ?? invoice.serviceTo ?? invoice.issueDate;
	const labels = Object.fromEntries(
		Object.entries(reclaimLabelKeys).flatMap(([key, value]) => (key === 'title' ? [] : [[key, t(value)]])),
	) as ReclaimLabels;
	return {
		title: t(reclaimLabelKeys.title),
		labels,
		data: {
			billingMode: t(billingModeLabelKeys[physioCase.billingMode]),
			biller: { name: data.practice.name, gln: settings.gln, zsr: settings.zsr },
			provider: {
				name: provider ? `${provider.firstName} ${provider.lastName}`.trim() : data.practice.name,
				gln: provider?.gln ?? settings.gln,
				zsr: provider?.zsr ?? '',
			},
			patient: {
				name: `${patient.firstName} ${patient.lastName}`.trim(),
				address: postalLines(patient.address),
				birthdate: patient.birthday ? date(patient.birthday) : '–',
				ahv: patient.ahvNumber,
				insuredId: patient.insuranceNumber,
			},
			insurer: data.insurer?.name ?? '',
			law: physioCase.law,
			reason: t(treatmentReasonLabelKeys[physioCase.reason]),
			period: from === to ? date(from) : `${date(from)} – ${date(to)}`,
			canton: settings.canton ?? '',
			referrer: [data.prescription?.doctor, physioCase.referrerGln && `GLN ${physioCase.referrerGln}`]
				.filter(Boolean)
				.join(' · '),
			diagnosis: physioCase.diagnosis,
		},
	};
}
