import { readFile } from 'node:fs/promises';
import { cachedAssets } from '@clinks/pdf/assets';
import { nodeFonts } from '@clinks/pdf/node-fonts';
import type { PdfAssets } from './input.ts';

/** Only PDF/A invoices need the sRGB output intent. */
export const nodeAssets = cachedAssets<PdfAssets>(async () => {
	const [fonts, profile] = await Promise.all([nodeFonts(), readFile(new URL('../assets/sRGB.icc', import.meta.url))]);
	return { ...fonts, icc: new Uint8Array(profile) };
});
