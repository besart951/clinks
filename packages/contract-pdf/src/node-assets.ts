import { readFile } from 'node:fs/promises';
import { nodeAssets } from '@clinks/invoice-pdf/node-assets';
import type { ContractPdfAssets } from './assets.ts';

let pending: Promise<ContractPdfAssets> | undefined;
export function nodeContractAssets(): Promise<ContractPdfAssets> {
	const file = (url: string | URL) => readFile(url instanceof URL ? url : new URL(url));
	pending ??= Promise.all([
		nodeAssets(),
		file(new URL('../assets/LiberationSans-Italic.ttf', import.meta.url)),
		file(new URL('../assets/LiberationSans-BoldItalic.ttf', import.meta.url)),
		file(import.meta.resolve('@fontsource/caveat/files/caveat-latin-400-normal.woff')),
	])
		.then(([{ regular, bold }, italic, boldItalic, handwriting]) => ({
			regular,
			bold,
			italic,
			boldItalic,
			handwriting,
		}))
		.catch((error) => {
			pending = undefined;
			throw error;
		});
	return pending;
}
