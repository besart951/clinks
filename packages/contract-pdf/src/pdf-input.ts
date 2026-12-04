import { PDFDocument, type PDFPage } from 'pdf-lib';

export const maxBasePdfBytes = 15 * 1024 * 1024;
const invalid = () => new Error('error.ws.contract_base_pdf_invalid');
export async function sha256(bytes: Uint8Array) {
	const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
	return Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, '0')).join('');
}
export function pageGeometry(page: PDFPage) {
	const media = page.getMediaBox(),
		crop = page.getCropBox();
	const x = Math.max(media.x, crop.x),
		y = Math.max(media.y, crop.y);
	const w = Math.min(media.x + media.width, crop.x + crop.width) - x,
		h = Math.min(media.y + media.height, crop.y + crop.height) - y;
	const rotation = ((page.getRotation().angle % 360) + 360) % 360;
	if (!(w > 0 && h > 0) || ![0, 90, 180, 270].includes(rotation)) throw invalid();
	return { x, y, w, h, rotation, width: rotation % 180 ? h : w, height: rotation % 180 ? w : h };
}
export async function loadBasePdf(bytes: Uint8Array) {
	if (bytes.length > maxBasePdfBytes || new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') throw invalid();
	try {
		const doc = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: true });
		if (doc.isEncrypted || doc.getPageCount() < 1 || doc.getPageCount() > 50) throw invalid();
		doc.getPages().forEach(pageGeometry);
		return doc;
	} catch {
		throw invalid();
	}
}
export async function validateUploadedBasePdf(bytes: Uint8Array) {
	const doc = await loadBasePdf(bytes);
	return {
		pageCount: doc.getPageCount(),
		pages: doc.getPages().map((page) => {
			const { width, height, rotation } = pageGeometry(page);
			return { width, height, rotation };
		}),
		sha256: await sha256(bytes),
	};
}
