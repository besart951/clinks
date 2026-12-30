import type { ContractId } from '../shared/ids.ts';

export type SigningEvidence = { contractId: ContractId; completed: boolean; sealedPdf: Uint8Array | null };
export interface ContractSigningProvider {
	providerKind: 'ees_internal' | 'qes_external';
	prepareSigning: (contractId: ContractId) => Promise<{ reference: string }>;
	verifyCompletion: (reference: string, evidence: SigningEvidence) => Promise<boolean>;
	fetchSealedDocument: (reference: string, evidence: SigningEvidence) => Promise<Uint8Array | null>;
}
export const internalSigningProvider: ContractSigningProvider = {
	providerKind: 'ees_internal',
	prepareSigning: async (contractId) => ({ reference: contractId }),
	verifyCompletion: async (reference, evidence) =>
		reference === evidence.contractId && evidence.completed && !!evidence.sealedPdf?.byteLength,
	fetchSealedDocument: async (reference, evidence) =>
		reference === evidence.contractId && evidence.completed ? (evidence.sealedPdf?.slice() ?? null) : null,
};
