import { postalLines } from '@clinks/domain/address';
import { PDFName, rgb, type PDFPage } from 'pdf-lib';
import { ink, margin, mm, muted, wrap, type Writer } from './layout.ts';
import { type InvoicePdfInput } from './input.ts';

export async function drawHeader(
	writer: Pick<Writer, 'page' | 'y' | 'fonts' | 'gap' | 'text'>,
	input: Pick<InvoicePdfInput, 'tenant' | 'recipient'>,
) {
	const { tenant, recipient } = input;
	const top = writer.y;
	const embedded = tenant.logoDataUrl ? await embedLogo(writer.page, tenant.logoDataUrl) : null;
	if (embedded) {
		const { image: logo, png } = embedded;
		if (png) {
			const context = writer.page.doc.context;
			writer.page.node.set(PDFName.of('Group'), context.obj({ Type: 'Group', S: 'Transparency', CS: 'DeviceRGB' }));
		}
		const height = 12 * mm;
		const width = Math.min((logo.width / logo.height) * height, 60 * mm);
		writer.page.drawImage(logo, { x: margin, y: writer.y - height, width, height });
		writer.gap(height + 2 * mm);
	} else writer.text(tenant.name, { size: 13, color: brand(tenant.brandColor) });
	for (const line of [...postalLines(tenant.address), tenant.vatNumber])
		if (line.trim()) writer.text(line, { size: 9, color: muted });
	// The recipient sits where a right-hand window envelope shows it.
	if (recipient) {
		let y = top - 25 * mm;
		for (const line of [recipient.name, ...postalLines(recipient.address)].flatMap((value) =>
			wrap(value, writer.fonts.regular, 10, 72 * mm),
		)) {
			writer.page.drawText(line, { x: 118 * mm, y, size: 10, font: writer.fonts.regular, color: ink });
			y -= 14;
		}
		writer.y = Math.min(writer.y, y - 4 * mm);
	}
	writer.y = Math.min(writer.y, top - 62 * mm);
}

async function embedLogo(page: PDFPage, dataUrl: string) {
	const match = /^data:image\/(png|jpe?g);base64,(.+)$/u.exec(dataUrl);
	if (!match) return null;
	const doc = page.doc;
	try {
		const bytes = Uint8Array.from(atob(match[2]), (char) => char.charCodeAt(0));
		const image = match[1] === 'png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
		return { image, png: match[1] === 'png' };
	} catch {
		return null;
	}
}

function brand(color: string) {
	const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/iu.exec(color);
	return match ? rgb(parseInt(match[1], 16) / 255, parseInt(match[2], 16) / 255, parseInt(match[3], 16) / 255) : ink;
}
