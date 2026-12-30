import type { ContractDocument, ContractSignerRole, ContractTemplate } from './model.ts';

export function validContractIssueOptions(
	template: Pick<ContractTemplate, 'kind' | 'scope'>,
	input: { linkDocument: boolean; documentJsonOverride?: ContractDocument },
) {
	if (input.documentJsonOverride && template.kind !== 'editor') return false;
	return !input.linkDocument || (template.scope !== 'physio' && template.scope !== 'spitex');
}

type SignerInput = { roleKey: string; userId?: string; partyId?: string; signerEmail?: string };
export type SignerAssignment<T> = { role: ContractSignerRole; signer: T };

/** A role is filled at most once. Preserve the template's order even for shuffled submissions. */
export function matchContractSigners<T extends SignerInput>(
	roles: readonly ContractSignerRole[],
	signers: readonly T[],
	requireExternalEmail: boolean,
): SignerAssignment<T>[] | null {
	const byRole = new Map(signers.map((signer) => [signer.roleKey, signer]));
	if (byRole.size !== signers.length) return null;
	const assignments: SignerAssignment<T>[] = [];
	for (const role of roles) {
		const signer = byRole.get(role.key);
		if (!signer) {
			if (role.required) return null;
			continue;
		}
		if (role.kind === 'practice' && !signer.userId) return null;
		if (role.kind === 'external' && (signer.userId || (requireExternalEmail && !signer.signerEmail))) return null;
		assignments.push({ role, signer });
		byRole.delete(role.key);
	}
	return byRole.size ? null : assignments;
}

/** Only the current tenant's active memberships and known parties may supply identities. */
export function resolveContractSigners<T extends SignerInput>(
	assignments: readonly SignerAssignment<T>[],
	memberEmails: ReadonlyMap<string, string>,
	parties: ReadonlySet<string>,
) {
	const resolved = [];
	for (const { role, signer } of assignments) {
		if (signer.partyId && !parties.has(signer.partyId)) return null;
		const email = signer.userId ? memberEmails.get(signer.userId) : signer.signerEmail;
		if (signer.userId && email === undefined) return null;
		resolved.push({ role, signer, email: email ?? null });
	}
	return resolved;
}
