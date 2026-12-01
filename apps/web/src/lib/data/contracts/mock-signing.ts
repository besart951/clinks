import { contractLogo } from './logo.ts';
import { activeSignersForOrder, computeContractStatus, validateSignerSubmission } from '@clinks/domain/contracts';
import { type MockRecord, type MockSigner, type ContractDemoStore, audit } from './mock-store.ts';
import type { Submit } from '@clinks/contracts/contracts';
import { baseFromDemo } from './mock-templates.ts';
import type { ContractEditorPdfInput } from '@clinks/contract-pdf';

export const openRecord = (r: MockRecord) => r.status === 'pending' || r.status === 'partially_signed';
export const effectiveStatus = (r: MockRecord) =>
	openRecord(r) && Date.parse(r.expiresAt) <= Date.now() ? 'expired' : r.status;
export function activate(r: MockRecord) {
	for (const s of activeSignersForOrder(r.signers, r.order)) if (s.status === 'waiting') s.status = 'pending';
}
export function submitDemo(store: ContractDemoStore, r: MockRecord, s: MockSigner, input: Submit) {
	const receipt = JSON.stringify(input);
	if (s.status === 'signed' && s.receipt === receipt) return;
	if (!openRecord(r) || effectiveStatus(r) === 'expired' || s.status !== 'pending') throw store.error('conflict');
	if (!input.consent || !input.place.trim() || validateSignerSubmission(r.fields, s.roleKey, input.values).length)
		throw store.error('validation');
	s.values = input.values;
	s.place = input.place;
	s.signedAt = new Date().toISOString();
	s.receipt = receipt;
	s.status = 'signed';
	audit(r, 'signed', s.id);
	r.status = computeContractStatus(r.signers);
	activate(r);
	if (r.status === 'signed') {
		r.completedAt = s.signedAt;
		audit(r, 'sealed');
	}
}
export function practiceDemo(
	store: ContractDemoStore,
	r: MockRecord,
	input: { roleKey: string; place: string; values: Submit['values']; useSavedSignature: boolean },
) {
	const { tenantId, userId } = store.caller();
	const s = r.signers.find(
		(s) => s.roleKey === input.roleKey && s.kind === 'practice' && (!s.userId || s.userId === userId),
	);
	if (!s) throw store.error('forbidden');
	const values = { ...input.values };
	if (input.useSavedSignature) {
		const sig = store.read().signatures[tenantId + ':' + userId];
		if (!sig) throw store.error('validation');
		for (const field of r.fields) if (field.roleKey === s.roleKey && field.type === 'signature') values[field.id] = sig;
	}
	submitDemo(store, r, s, { place: input.place, consent: true, values });
}
export async function mockPdf(store: ContractDemoStore, r: MockRecord) {
	if (r.legacy && r.status === 'signed') return store.legacy!.download(r.id);
	const key = 'clinks.demo.signed.' + r.id;
	if (r.status === 'signed') {
		const existing = await store.files.get(key);
		if (existing) return existing;
	}
	const [{ renderEditorContractPdf, renderOverlayContractPdf, appendAuditCertificatePage }, { browserContractAssets }] =
		await Promise.all([import('@clinks/contract-pdf'), import('../contract-pdf-assets.ts')]);
	const assets = await browserContractAssets();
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
	let bytes =
		r.kind === 'editor'
			? await renderEditorContractPdf(input, assets)
			: await renderOverlayContractPdf(
					new Uint8Array(await (await baseFromDemo(store, r.templateVersionId!)).arrayBuffer()),
					input,
					assets,
				);
	if (r.status === 'signed' && r.completedAt) {
		const version =
			store
				.read()
				.templates.find((t) => t.id === r.templateId)
				?.versions.find((v) => v.id === r.templateVersionId)?.versionNumber ?? 1;
		bytes = await appendAuditCertificatePage(
			bytes,
			{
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
			},
			assets,
		);
	}
	const pdf = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
	if (r.status === 'signed') await store.files.put(key, pdf);
	return pdf;
}
