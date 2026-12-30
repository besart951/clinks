import type { ContractCertificate, ContractEditorPdfInput } from '@clinks/contract-pdf';
import { contractLogo } from '../../data/contracts/logo.ts';
import type { ContractDemoStore, MockRecord } from './store.ts';
import { baseFromDemo } from './template-pdfs.ts';

function certificate(store: ContractDemoStore, r: MockRecord): ContractCertificate | undefined {
	if (r.status !== 'signed' || !r.completedAt) return;
	const version =
		store
			.read()
			.templates.find((t) => t.id === r.templateId)
			?.versions.find((v) => v.id === r.templateVersionId)?.versionNumber ?? 1;

	return {
		id: r.id,
		title: r.title,
		version,
		locale: r.locale,
		issuedAt: r.createdAt,
		completedAt: r.completedAt,
		provider: 'EES / CLinks',
		signers: r.signers.map((s) => ({
			role: s.roleLabel,
			name: s.signerName,
			email: s.signerEmail,
			status: store.context.localize(`ui.ws.contract.status_${s.status}`),
			place: s.place,
			signatureType: Object.values(s.values).find((v) => typeof v === 'object')?.kind,
			signedAt: s.signedAt,
			otpVerified: !!s.verified,
		})),
	};
}

export async function mockPdf(store: ContractDemoStore, r: MockRecord) {
	const key = 'clinks.demo.signed.' + r.id;
	if (r.status === 'signed') {
		const existing = await store.files.get(key);
		if (existing) return existing;
	}
	const input: ContractEditorPdfInput = {
		documentJson: r.documentJson ?? { type: 'doc', content: [] },
		fields: r.fields,
		title: r.title,
		locale: r.locale,
		roleLabels: Object.fromEntries(r.roles.map((s) => [s.key, s.label])),
		values: Object.assign({}, ...r.signers.map((s) => s.values)),
		draft: r.status !== 'signed',
		layout: {
			logo: contractLogo(r.logo),
			header: typeof r.documentJson?.attrs?.header === 'string' ? r.documentJson.attrs.header : undefined,
			margin: typeof r.documentJson?.attrs?.margin === 'number' ? r.documentJson.attrs.margin : undefined,
			footer: r.documentJson?.attrs?.footer !== false,
		},
	};

	const base = r.kind === 'editor' ? undefined : await baseFromDemo(store, r.templateVersionId!);
	const { contractPdf } = await import('../../data/contracts/render-pdf.ts');
	const pdf = await contractPdf(input, base, certificate(store, r));
	if (r.status === 'signed') await store.files.put(key, pdf);
	return pdf;
}
