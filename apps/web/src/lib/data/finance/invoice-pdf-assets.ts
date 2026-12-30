import iccUrl from '@clinks/invoice-pdf/assets/sRGB.icc?url';
import type { PdfAssets } from '@clinks/invoice-pdf/render';
import { bytesOf } from '../data-url.ts';
import { cachedAssets } from '@clinks/pdf/assets';
import { browserFonts } from '../pdf/fonts.ts';

/** Only invoices use the colour profile. Reports and contracts share the fonts. */
export const browserPdfAssets = cachedAssets<PdfAssets>(async () => {
	const [fonts, icc] = await Promise.all([browserFonts(), bytesOf(iccUrl)]);
	return { ...fonts, icc };
});
