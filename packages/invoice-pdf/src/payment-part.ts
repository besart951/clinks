import { postalLines } from '@clinks/domain/address';
import { formatIban, formatReference, paymentDetails, qrBillPayload } from '@clinks/domain/qr-bill';
import type { Rappen } from '@clinks/domain/records';
import {
	lineTo,
	moveTo,
	popGraphicsState,
	pushGraphicsState,
	setLineWidth,
	setStrokingRgbColor,
	stroke,
	type PDFPage,
} from 'pdf-lib';
import { ink, mm, muted, pageWidth, wrap, type Fonts } from './layout.ts';
import { type Label } from './formatting.ts';
import { type InvoicePdfInput, type PdfParty } from './input.ts';
import { drawQrCode } from './qr-code.ts';

/** Height of the Swiss QR payment part at the foot of the last page (SIX style guide). */
export const qrPartHeight = 105 * mm;

/** The payment slip prints the structured address encoded by the QR, including no free-text postal supplement. */
function paymentAddressLines(party: PdfParty): string[] {
	return [party.name, ...postalLines({ ...party.address, extra: undefined })];
}

/** The Swiss QR payment part: receipt (62 mm) and payment part (148 mm), 105 mm high, as in the SIX style guide. */
export async function drawPaymentPart(
	page: PDFPage,
	fonts: Fonts,
	input: InvoicePdfInput,
	amount: Rappen | null,
	label: Label,
) {
	const details = paymentDetails(input.tenant, input.invoice.number);
	const top = qrPartHeight;
	const receiptWidth = 62 * mm;
	// Separation lines, with the note to cut along them.
	page.drawLine({
		start: { x: 0, y: top },
		end: { x: pageWidth, y: top },
		thickness: 0.5,
		color: ink,
		dashArray: [3, 2],
	});
	page.drawLine({
		start: { x: receiptWidth, y: 0 },
		end: { x: receiptWidth, y: top },
		thickness: 0.5,
		color: ink,
		dashArray: [3, 2],
	});
	const note = label('separate');
	page.drawText(note, {
		x: (pageWidth - fonts.regular.widthOfTextAtSize(note, 7)) / 2,
		y: top + 2 * mm,
		size: 7,
		font: fonts.regular,
		color: muted,
	});
	const money =
		amount === null
			? ''
			: new Intl.NumberFormat('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
					.format(amount / 100)
					.replace(/[’']/gu, ' ');
	const creditor = { name: input.tenant.name, address: input.tenant.address };
	const account = details ? formatIban(details.iban) : formatIban(input.tenant.iban);
	const reference = details?.reference ? formatReference(details.reference) : null;
	const message = label('message', { number: input.invoice.number });

	// Receipt.
	let y = top - 5 * mm;
	const rx = 5 * mm;
	const block = (
		heading: string,
		lines: string[],
		x: number,
		size: number,
		headingSize: number,
		width: number,
		minY: number,
	) => {
		if (y - headingSize < minY) return;
		page.drawText(heading, { x, y: y - headingSize, size: headingSize, font: fonts.bold, color: ink });
		y -= headingSize + 2;
		for (const line of lines.flatMap((value) => wrap(value, fonts.regular, size, width))) {
			if (y - size < minY) break;
			page.drawText(line, { x, y: y - size, size, font: fonts.regular, color: ink });
			y -= size + 1.5;
		}
		y -= 9;
	};
	page.drawText(label('receipt'), { x: rx, y: y - 11, size: 11, font: fonts.bold, color: ink });
	y -= 7 * mm;
	// Leave room for the preprinted address field below the other mandatory information.
	const receiptDebtorTop = 59 * mm;
	const receiptInfoFloor = input.recipient ? 42 * mm : receiptDebtorTop + 12;
	block(label('account'), [account, ...paymentAddressLines(creditor)], rx, 8, 6, 52 * mm, receiptInfoFloor);
	if (reference) block(label('reference'), [reference], rx, 8, 6, 52 * mm, receiptInfoFloor);
	if (input.recipient) block(label('payableBy'), paymentAddressLines(input.recipient), rx, 8, 6, 52 * mm, 42 * mm);
	else {
		page.drawText(label('payableByBlank'), { x: rx, y: receiptDebtorTop + 2, size: 6, font: fonts.bold, color: ink });
		drawHandwritingField(page, rx, receiptDebtorTop, 52, 20);
	}
	drawAmount(page, fonts, rx, 37 * mm, label, money, 'receipt');
	const acceptance = label('acceptancePoint');
	page.drawText(acceptance, {
		x: receiptWidth - 5 * mm - fonts.bold.widthOfTextAtSize(acceptance, 6),
		y: 23 * mm,
		size: 6,
		font: fonts.bold,
		color: ink,
	});

	// Payment part.
	const px = receiptWidth + 5 * mm;
	page.drawText(label('paymentPart'), { x: px, y: top - 5 * mm - 11, size: 11, font: fonts.bold, color: ink });
	if (details)
		await drawQrCode(
			page,
			qrBillPayload({
				iban: details.iban,
				creditor,
				debtor: input.recipient,
				amount,
				reference: details.reference,
				message,
			}),
			px,
			top - 17 * mm - 46 * mm,
		);
	drawAmount(page, fonts, px, 37 * mm, label, money, 'payment');
	y = top - 5 * mm;
	const cx = 118 * mm;
	const paymentDebtorTop = 40 * mm;
	const paymentInfoFloor = input.recipient ? 6 * mm : paymentDebtorTop + 14;
	block(label('account'), [account, ...paymentAddressLines(creditor)], cx, 10, 8, 87 * mm, paymentInfoFloor);
	if (reference) block(label('reference'), [reference], cx, 10, 8, 87 * mm, paymentInfoFloor);
	block(label('additionalInfo'), [message], cx, 10, 8, 87 * mm, paymentInfoFloor);
	if (input.recipient) block(label('payableBy'), paymentAddressLines(input.recipient), cx, 10, 8, 87 * mm, 6 * mm);
	else {
		page.drawText(label('payableByBlank'), { x: cx, y: paymentDebtorTop + 2, size: 8, font: fonts.bold, color: ink });
		drawHandwritingField(page, cx, paymentDebtorTop, 65, 25);
	}
}

/** SIX QR-bill IG 2.4 (valid 14 Nov 2026), §§3.5.3–4 and 3.6.2–3; Style Guide p. 7. */
function drawHandwritingField(page: PDFPage, x: number, top: number, widthMm: number, heightMm: number) {
	const right = x + widthMm * mm;
	const bottom = top - heightMm * mm;
	const arm = 3 * mm;
	page.pushOperators(
		pushGraphicsState(),
		setStrokingRgbColor(0, 0, 0),
		setLineWidth(0.75),
		moveTo(x + arm, top),
		lineTo(x, top),
		lineTo(x, top - arm),
		moveTo(right - arm, top),
		lineTo(right, top),
		lineTo(right, top - arm),
		moveTo(x + arm, bottom),
		lineTo(x, bottom),
		lineTo(x, bottom + arm),
		moveTo(right - arm, bottom),
		lineTo(right, bottom),
		lineTo(right, bottom + arm),
		stroke(),
		popGraphicsState(),
	);
}

function drawAmount(
	page: PDFPage,
	fonts: Fonts,
	x: number,
	y: number,
	label: Label,
	money: string,
	part: 'receipt' | 'payment',
) {
	const receipt = part === 'receipt';
	const headingSize = receipt ? 6 : 8;
	const size = receipt ? 8 : 10;
	const amountX = x + 14 * mm;
	page.drawText(label('currency'), { x, y, size: headingSize, font: fonts.bold, color: ink });
	page.drawText(label('amount'), { x: amountX, y, size: headingSize, font: fonts.bold, color: ink });
	page.drawText('CHF', { x, y: y - size - 3, size, font: fonts.regular, color: ink });
	if (money) page.drawText(money, { x: amountX, y: y - size - 3, size, font: fonts.regular, color: ink });
	else {
		// The 40 mm field must fit its 51 mm column; keep the heading clear of the currency label.
		drawHandwritingField(page, receipt ? amountX : x + 10 * mm, y - 3, receipt ? 30 : 40, receipt ? 10 : 15);
	}
}
