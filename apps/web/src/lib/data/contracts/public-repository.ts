import type { Submit, PublicContract } from '@clinks/contracts/contracts';

export interface PublicContractsRepo {
	view(): Promise<PublicContract>;
	requestOtp(): Promise<void>;
	verifyOtp(code: string): Promise<void>;
	submit(input: Submit): Promise<{ signedAt: string; sealedPdfAvailable: boolean }>;
	decline(reason: string): Promise<void>;
	pdf(sealed: boolean): Promise<Blob>;
}
export class PublicContractError extends Error {
	constructor(
		readonly status: number,
		message: string,
		readonly code?: string,
	) {
		super(message);
	}
}
