import { matchesReceipt } from './receipts.ts';
import {
	canonicalContractPayload,
	activeSignersForOrder,
	computeContractStatus,
	validateSignerSubmission,
} from '@clinks/domain/contracts';
import { type MockRecord, type MockSigner, type ContractDemoStore, audit } from './store.ts';
import type { Submit } from '@clinks/contracts/contracts';

export const openRecord = (r: MockRecord) => r.status === 'pending' || r.status === 'partially_signed';
export const effectiveStatus = (r: MockRecord) =>
	openRecord(r) && Date.parse(r.expiresAt) <= Date.now() ? 'expired' : r.status;
export function activate(r: MockRecord) {
	for (const s of activeSignersForOrder(r.signers, r.order)) if (s.status === 'waiting') s.status = 'pending';
}
export function submitDemo(store: ContractDemoStore, r: MockRecord, s: MockSigner, input: Submit) {
	const receipt = canonicalContractPayload(input);
	if (s.status === 'signed' && s.receipt && matchesReceipt(s.receipt, receipt)) return;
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
