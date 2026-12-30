import { readFile } from 'node:fs/promises';
import { cachedAssets } from '@clinks/pdf/assets';
import { nodeFonts } from '@clinks/pdf/node-fonts';
import type { ContractPdfAssets } from './assets.ts';

export const nodeContractAssets = cachedAssets<ContractPdfAssets>(async () => {
	const [fonts, italic, boldItalic, handwriting] = await Promise.all([
		nodeFonts(),
		readFile(new URL('../assets/LiberationSans-Italic.ttf', import.meta.url)),
		readFile(new URL('../assets/LiberationSans-BoldItalic.ttf', import.meta.url)),
		readFile(new URL(import.meta.resolve('@fontsource/caveat/files/caveat-latin-400-normal.woff'))),
	]);
	return { ...fonts, italic, boldItalic, handwriting };
});
