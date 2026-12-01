import { renderEditorContractPdf, type ContractEditorPdfInput } from '@clinks/contract-pdf';
import { nodeContractAssets } from '@clinks/contract-pdf/node-assets';
import { documentLayout } from '@clinks/contracts/contracts';
import { ApiError } from '../../errors.ts';

export function practiceLogo(value: string | null) {
	if (!value || value.length > 1_350_000) return;
	const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/u.exec(value);
	if (!match) return;
	const bytes = Buffer.from(match[2], 'base64');
	if (match[1] === 'jpeg')
		return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? { format: 'jpeg' as const, bytes } : undefined;
	if (
		bytes.length < 33 ||
		bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
		bytes.subarray(12, 16).toString() !== 'IHDR'
	)
		return;
	const width = bytes.readUInt32BE(16),
		height = bytes.readUInt32BE(20);
	if (!width || !height || width * height > 4_000_000) return;
	return { format: 'png' as const, bytes };
}

/** Use the same frozen page settings and practice logo for the issuance check and the final document. */
export async function editorPdf(input: ContractEditorPdfInput, logoDataUrl: string | null) {
	const layout = documentLayout.parse(input.documentJson.attrs ?? {});
	try {
		return await renderEditorContractPdf(
			{ ...input, layout: { ...layout, logo: layout.showLogo ? practiceLogo(logoDataUrl) : undefined } },
			await nodeContractAssets(),
		);
	} catch (error) {
		if (
			error instanceof Error &&
			['error.ws.contract_field_overflow', 'error.ws.contract_text_unsupported'].includes(error.message)
		)
			throw new ApiError(
				422,
				error.message === 'error.ws.contract_field_overflow'
					? 'error.ws.contract_field_overflow'
					: 'error.ws.contract_text_unsupported',
			);
		throw error;
	}
}
