import { boldItalicUrl, handwritingUrl, italicUrl } from '@clinks/contract-pdf/browser-fonts';
import type { ContractPdfAssets } from '@clinks/contract-pdf/assets';
import { browserPdfAssets } from './invoice-pdf-assets.ts';
import { bytesOf } from './data-url.ts';
let pending: Promise<ContractPdfAssets> | undefined;
export function browserContractAssets(): Promise<ContractPdfAssets> {
	pending ??= Promise.all([browserPdfAssets(), bytesOf(italicUrl), bytesOf(boldItalicUrl), bytesOf(handwritingUrl)])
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
