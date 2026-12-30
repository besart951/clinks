import {
	renderEditorContractPdf,
	renderOverlayContractPdf,
	appendAuditCertificatePage,
	type ContractCertificate,
	type ContractEditorPdfInput,
} from '@clinks/contract-pdf';
import { browserContractAssets } from './pdf-assets.ts';

export async function contractPdf(input: ContractEditorPdfInput, base?: Blob, certificate?: ContractCertificate) {
	const assets = await browserContractAssets();
	const pages = base
		? await renderOverlayContractPdf(new Uint8Array(await base.arrayBuffer()), input, assets)
		: await renderEditorContractPdf(input, assets);
	const bytes = certificate ? await appendAuditCertificatePage(pages, certificate, assets) : pages;
	return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
}
