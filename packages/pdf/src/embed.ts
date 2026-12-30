import fontkit from '@pdf-lib/fontkit';
import type { PDFDocument, PDFFont } from 'pdf-lib';
import type { FontBytes, FontPair } from './assets.ts';

/** A font belongs to a single document. Only the original bytes can be reused across documents. */
export function fontEmbedder(document: PDFDocument) {
	document.registerFontkit(fontkit);
	return (bytes: Uint8Array) => document.embedFont(bytes, { subset: true });
}

export async function embedFonts(document: PDFDocument, assets: FontBytes): Promise<FontPair<PDFFont>> {
	const embed = fontEmbedder(document);
	return { regular: await embed(assets.regular), bold: await embed(assets.bold) };
}
