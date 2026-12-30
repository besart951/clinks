import { invoiceTotals } from '@clinks/domain/money';
import { embedFonts } from '@clinks/pdf/embed';
import { PDFDocument } from 'pdf-lib';
import { pdfLabelKeys } from './labels.ts';
import { margin, mm } from './layout.ts';
import { drawContent } from './content.ts';
import { formatters, type Label } from './formatting.ts';
import { type InvoicePdfInput, type PdfAssets } from './input.ts';
import { drawHeader } from './letterhead.ts';
import { PageWriter } from './page-writer.ts';
import { drawPaymentPart, qrPartHeight } from './payment-part.ts';
import { setPdfA } from './pdf-a.ts';

/** Renders an invoice or a reminder as PDF/A-2b, the QR payment part at the foot of its last page. */
export async function renderInvoicePdf(input: InvoicePdfInput, assets: PdfAssets): Promise<Uint8Array> {
	const now = input.now ?? new Date();
	const doc = await PDFDocument.create({ updateMetadata: false });
	const fonts = await embedFonts(doc, assets);
	const label: Label = (key, params) => input.t(pdfLabelKeys[key], params);
	const format = formatters(input.locale);
	const title = input.reminder
		? `${label('reminder', { level: input.reminder.level })} · ${input.invoice.number}`
		: input.reclaim
			? `${input.reclaim.title} ${input.invoice.number}`
			: `${label(input.invoice.kind === 'credit_note' ? 'creditNote' : 'invoice')} ${input.invoice.number}`;

	const writer = new PageWriter(doc, fonts);
	await drawHeader(writer, input);
	writer.text(title, { font: fonts.bold, size: 16 });
	writer.gap(2 * mm);
	const totals = invoiceTotals(input.invoice);
	const open = Math.max(0, totals.balance) + (input.reminder?.fee ?? 0);

	drawContent(writer, input, totals, label, format);
	if (input.invoice.kind !== 'credit_note') {
		const qrPage = writer.reserve(qrPartHeight, input.reclaim ? 6 * mm : margin);
		await drawPaymentPart(qrPage, fonts, input, open > 0 ? open : null, label);
	}
	writer.numberPages((page, count) => label('page', { page, count }));

	setPdfA(doc, { title, author: input.tenant.name, now, icc: assets.icc, lang: input.locale });
	return doc.save({ useObjectStreams: false });
}

export type { InvoicePdfInput, PdfAssets, PdfParty, PdfReminder } from './input.ts';
