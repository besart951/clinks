import { boldItalicUrl, handwritingUrl, italicUrl } from '@clinks/contract-pdf/browser-fonts';
import type { ContractPdfAssets } from '@clinks/contract-pdf/assets';
import { bytesOf } from '../data-url.ts';
import { cachedAssets } from '@clinks/pdf/assets';
import { browserFonts } from '../pdf/fonts.ts';

export const browserContractAssets = cachedAssets<ContractPdfAssets>(async () => {
	const [fonts, italic, boldItalic, handwriting] = await Promise.all([
		browserFonts(),
		bytesOf(italicUrl),
		bytesOf(boldItalicUrl),
		bytesOf(handwritingUrl),
	]);
	return { ...fonts, italic, boldItalic, handwriting };
});
