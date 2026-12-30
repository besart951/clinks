import type { FontBytes } from '@clinks/pdf/assets';
export interface ContractPdfAssets extends FontBytes {
	italic: Uint8Array;
	boldItalic: Uint8Array;
	handwriting: Uint8Array;
}
