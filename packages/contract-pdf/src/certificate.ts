import { PDFDocument } from 'pdf-lib';
import type { ContractPdfAssets } from './assets.ts';
import type { ContractCertificate } from './model.ts';
import { labels } from './labels.ts';
import { sha256 } from './pdf-input.ts';
import { renderEditorContractPdf } from './editor.ts';
import type { ContractDocumentNode } from '@clinks/domain/contracts';

export async function appendAuditCertificatePage(
	content: Uint8Array,
	certificate: ContractCertificate,
	assets: ContractPdfAssets,
) {
	const doc = await PDFDocument.load(content, { updateMetadata: false });
	const t = labels(certificate.locale);
	const date = new Intl.DateTimeFormat(certificate.locale, {
		timeZone: 'Europe/Zurich',
		dateStyle: 'medium',
		timeStyle: 'long',
	});
	const p = (text: string): ContractDocumentNode => ({ type: 'paragraph', content: [{ type: 'text', text }] });
	const h = (text: string, level: number): ContractDocumentNode => ({
		type: 'heading',
		attrs: { level },
		content: [{ type: 'text', text }],
	});
	const table = (rows: string[][]): ContractDocumentNode => ({
		type: 'table',
		content: rows.map(([key, value]) => ({
			type: 'tableRow',
			content: [
				{ type: 'tableHeader', content: [p(key)] },
				{ type: 'tableCell', content: [p(value)] },
			],
		})),
	});
	const block: ContractDocumentNode[] = [
		h(t('ui.ws.contract_certificate'), 1),
		h(certificate.title, 2),
		table([
			[t('ui.ws.contract_cert_id'), certificate.id],
			[t('ui.ws.contract_cert_version'), String(certificate.version)],
			[t('ui.ws.contract_cert_issued'), date.format(new Date(certificate.issuedAt))],
			[t('ui.ws.contract_cert_completed'), date.format(new Date(certificate.completedAt))],
			[t('ui.ws.contract_cert_content_hash'), await sha256(content)],
			[t('ui.ws.contract_cert_provider'), certificate.provider],
		]),
	];
	for (const s of certificate.signers) {
		block.push(
			h(s.role, 3),
			table([
				[t('ui.ws.contract_cert_name'), s.name],
				[t('ui.ws.contract_cert_email'), s.email ?? '–'],
				[t('ui.ws.contract_cert_status'), s.status],
				[t('ui.ws.calendar.location'), s.place ?? '–'],
				[
					t('ui.ws.contract_cert_method'),
					s.signatureType
						? t(s.signatureType === 'drawn' ? 'ui.ws.contract_cert_drawn' : 'ui.ws.contract_cert_typed')
						: '–',
				],
				[
					t('ui.ws.contract_cert_otp'),
					t(s.otpVerified ? 'ui.ws.contract_cert_verified' : 'ui.ws.contract_cert_unverified'),
				],
				[t('ui.ws.contract_cert_signed'), s.signedAt ? date.format(new Date(s.signedAt)) : '–'],
				[t('ui.ws.contract_cert_ip'), s.ipHash ?? '–'],
				[t('ui.ws.contract_cert_signature_hash'), s.signatureSha256 ?? '–'],
			]),
		);
	}
	const evidence = await PDFDocument.load(
		await renderEditorContractPdf(
			{
				title: t('ui.ws.contract_certificate'),
				locale: certificate.locale,
				fields: [],
				documentJson: { type: 'doc', content: block },
				layout: { footer: false },
			},
			assets,
		),
		{ updateMetadata: false },
	);
	for (const page of await doc.copyPages(evidence, evidence.getPageIndices())) doc.addPage(page);
	return doc.save();
}
