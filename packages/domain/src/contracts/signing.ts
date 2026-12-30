import {
	type SigningOrder,
	type ContractStatus,
	type ContractSignerRole,
	type ContractDocument,
	type ContractSigner,
} from './model.ts';
import { requiredContractTerms } from './text.ts';

/** An online booking supplies the patient's verified identity for exactly one required external signer. */
export function bookingContractSigner(roles: readonly ContractSignerRole[], document?: ContractDocument | null) {
	if (requiredContractTerms(document).some((key) => key !== 'booking.cancellationHours')) return null;
	const required = roles.filter((role) => role.required);
	return required.length === 1 && required[0].kind === 'external' ? required[0] : null;
}

type SigningStep = Pick<ContractSigner, 'status' | 'required' | 'signingOrder'>;
export function activeSignersForOrder<T extends SigningStep>(signers: readonly T[], order: SigningOrder): T[] {
	const open = signers.filter((s) => s.status === 'waiting' || s.status === 'pending');
	if (order === 'parallel') return open;
	const firstRequired = Math.min(...open.filter((s) => s.required).map((s) => s.signingOrder));
	return open.filter((s) => s.signingOrder <= firstRequired);
}
export function canSealContract(signers: readonly SigningStep[]): boolean {
	const required = signers.filter((s) => s.required);
	return (
		required.length > 0 &&
		required.every((s) => s.status === 'signed') &&
		!signers.some((s) => s.status === 'revoked' || s.status === 'declined')
	);
}
export function computeContractStatus(signers: readonly SigningStep[]): ContractStatus {
	if (signers.some((s) => s.status === 'revoked')) return 'revoked';
	if (signers.some((s) => s.status === 'declined')) return 'declined';
	if (canSealContract(signers)) return 'signed';
	return signers.some((s) => s.status === 'signed') ? 'partially_signed' : 'pending';
}
