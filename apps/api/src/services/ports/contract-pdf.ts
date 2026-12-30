import type { ContractPdfInput, ContractEditorPdfInput, ContractCertificate } from '@clinks/contract-pdf';

/** Contract data and PDF bytes cross this boundary. Font loading, drawing,
 * page layout and conversion of embedded logos stay in the adapter. */
export interface ContractPdf {
	clean(bytes: Uint8Array): Promise<{ bytes: Uint8Array; pageCount: number }>;
	editor(
		input: ContractEditorPdfInput,
		logoDataUrl: string | null,
	): Promise<{ bytes: Uint8Array; logoDataUrl: string | null }>;
	overlay(base: Uint8Array, input: ContractPdfInput): Promise<Uint8Array>;
	certify(content: Uint8Array, evidence: ContractCertificate): Promise<Uint8Array>;
}
