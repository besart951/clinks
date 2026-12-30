import { renderReport, type ReportDocument } from '@clinks/pdf/report';
import { browserFonts } from './fonts.ts';

export async function reportFile(document: ReportDocument, name: string) {
	const bytes = await renderReport(document, await browserFonts());
	return new File([new Uint8Array(bytes)], name, { type: 'application/pdf' });
}
