import { type InvoiceTotals } from '@clinks/domain/money';
import { ink, margin, mm, pageWidth, type TextWriter } from './layout.ts';
import { type Formatters, type Label } from './formatting.ts';
import { type InvoicePdfInput, type PdfReminder } from './input.ts';

export function drawReminder(
	writer: TextWriter,
	invoice: InvoicePdfInput['invoice'],
	reminder: PdfReminder,
	totals: InvoiceTotals,
	label: Label,
	format: Formatters,
) {
	writer.paragraph(
		reminder.text ||
			label('reminderIntro', {
				number: invoice.number,
				date: format.date(invoice.issueDate),
				due: format.date(invoice.dueDate),
			}),
		{ size: 10 },
	);
	writer.gap(5 * mm);
	// The invoice's own open amount, fees of earlier reminders and this reminder's fee, as separate lines.
	const open = Math.max(0, totals.balance);
	const invoiceOpen = Math.min(open, Math.max(0, totals.gross - totals.paid));
	const rows: [string, number][] = [[label('reminderOpen', { number: invoice.number }), invoiceOpen]];
	if (open > invoiceOpen) rows.push([label('reminderPreviousFees'), open - invoiceOpen]);
	if (reminder.fee > 0) rows.push([label('reminderFee'), reminder.fee]);
	rows.push([label('total'), open + reminder.fee]);
	writer.ensure(rows.length * 16 + 10);
	const fonts = writer.fonts;
	rows.forEach(([name, value], index) => {
		const font = index === rows.length - 1 ? fonts.bold : fonts.regular;
		const amount = format.money(value);
		writer.page.drawText(name, { x: margin, y: writer.y - 11, size: 10, font, color: ink });
		writer.page.drawText(amount, {
			x: pageWidth - margin - font.widthOfTextAtSize(amount, 10),
			y: writer.y - 11,
			size: 10,
			font,
			color: ink,
		});
		writer.y -= 16;
	});
	writer.gap(4 * mm);
	writer.paragraph(label('reminderDue', { due: format.date(reminder.dueDate) }), { size: 10 });
	if (reminder.interest) {
		writer.gap(2 * mm);
		writer.paragraph(
			label('reminderInterest', {
				date: format.date(reminder.date),
				rate: format.percent(reminder.interestRate ?? 500),
			}),
			{ size: 9.5 },
		);
	}
}
