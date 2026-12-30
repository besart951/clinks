import { rgb, type PDFPage } from 'pdf-lib';
import QRCode from 'qrcode';
import { mm } from './layout.ts';

/** The Swiss QR code, 46 × 46 mm without quiet zone, error correction M, with the Swiss cross of 7 mm. */
export async function drawQrCode(page: PDFPage, payload: string, x: number, y: number) {
	const code = QRCode.create(payload, { errorCorrectionLevel: 'M' });
	const size = code.modules.size;
	const cell = (46 * mm) / size;
	for (let row = 0; row < size; row++)
		for (let column = 0; column < size; column++)
			if (code.modules.get(row, column))
				page.drawRectangle({
					x: x + column * cell,
					y: y + (size - row - 1) * cell,
					width: cell + 0.01,
					height: cell + 0.01,
					color: rgb(0, 0, 0),
				});
	const center = { x: x + 23 * mm, y: y + 23 * mm };
	const square = (side: number, color: ReturnType<typeof rgb>) =>
		page.drawRectangle({ x: center.x - side / 2, y: center.y - side / 2, width: side, height: side, color });
	square(7 * mm, rgb(1, 1, 1));
	square(6.2 * mm, rgb(0, 0, 0));
	const arm = 3.9 * mm;
	const thick = 1.2 * mm;
	page.drawRectangle({
		x: center.x - arm / 2,
		y: center.y - thick / 2,
		width: arm,
		height: thick,
		color: rgb(1, 1, 1),
	});
	page.drawRectangle({
		x: center.x - thick / 2,
		y: center.y - arm / 2,
		width: thick,
		height: arm,
		color: rgb(1, 1, 1),
	});
}
