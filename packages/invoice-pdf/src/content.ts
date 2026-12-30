import { type InvoiceTotals } from '@clinks/domain/money';
import { mm, muted, type TextWriter } from './layout.ts';
import { drawReclaimLines, drawReclaimParties } from './reclaim-layout.ts';
import { type Formatters, type Label } from './formatting.ts';
import { type InvoicePdfInput } from './input.ts';
import { drawLines, drawTotals } from './positions.ts';
import { drawReminder } from './reminder.ts';

function introLines(input: InvoicePdfInput, label: Label, format: Formatters): string[] {
	const { invoice, reminder } = input;
	if (reminder)
		return [
			label('reminderDates', { issued: format.date(reminder.date), due: format.date(reminder.dueDate) }),
			label('message', { number: invoice.number }),
		];
	const lines = [label('dates', { issued: format.date(invoice.issueDate), due: format.date(invoice.dueDate) })];
	if (invoice.serviceFrom && invoice.serviceTo)
		lines.push(
			invoice.serviceFrom === invoice.serviceTo
				? label('serviceDate', { date: format.date(invoice.serviceFrom) })
				: label('servicePeriod', { from: format.date(invoice.serviceFrom), to: format.date(invoice.serviceTo) }),
		);
	return lines;
}

export function drawContent(
	writer: TextWriter,
	input: InvoicePdfInput,
	totals: InvoiceTotals,
	label: Label,
	format: Formatters,
) {
	// The slip keeps to one page with its payment part: the period is in its grid, the total on one line, no
	// closing line.
	const intro = introLines(input, label, format);
	for (const line of input.reclaim ? intro.slice(0, 1) : intro) writer.text(line, { color: muted, size: 9.5 });
	writer.gap((input.reclaim ? 3 : 6) * mm);
	if (input.reminder) drawReminder(writer, input.invoice, input.reminder, totals, label, format);
	else if (input.reclaim) {
		drawReclaimParties(writer, input.reclaim.data, input.reclaim.labels);
		drawReclaimLines(writer, input.invoice.lines, input.reclaim.labels, format);
		writer.text(`${label('total')}  CHF ${format.money(totals.gross)}`, {
			font: writer.fonts.bold,
			size: 10,
			align: 'right',
		});
	} else {
		drawLines(writer, input.invoice.lines, label, format);
		drawTotals(writer, totals, label, format);
	}
	if (input.invoice.notes && !input.reminder) writer.paragraph(input.invoice.notes, { size: 9.5 });
	if (!input.reclaim) {
		writer.gap(4 * mm);
		writer.text(label('thanks'), { color: muted, size: 9.5 });
	}
	if (input.tenant.invoiceSettings.footer) {
		writer.gap(3 * mm);
		writer.paragraph(input.tenant.invoiceSettings.footer, { size: 8, color: muted });
	}
}
