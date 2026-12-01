import type { ContractDocument, ContractFieldDefinition, ContractFieldValues } from '@clinks/domain/contracts';

export type ContractPdfLocale = 'de-CH' | 'en-US';
export type ContractPdfInput = {
	title: string;
	locale: ContractPdfLocale;
	fields: readonly ContractFieldDefinition[];
	values?: ContractFieldValues;
	roleLabels?: Readonly<Record<string, string>>;
	draft?: boolean;
};
export type ContractEditorPdfInput = ContractPdfInput & {
	documentJson: ContractDocument;
	layout?: { margin?: number; header?: string; footer?: boolean; logo?: { bytes: Uint8Array; format: 'png' | 'jpeg' } };
};
export type CertificateSigner = {
	role: string;
	name: string;
	email?: string | null;
	status: string;
	place?: string | null;
	signatureType?: 'typed' | 'drawn' | null;
	otpVerified: boolean;
	signedAt?: string | null;
	ipHash?: string | null;
	signatureSha256?: string | null;
};
export type ContractCertificate = {
	id: string;
	title: string;
	version: number | string;
	issuedAt: string;
	completedAt: string;
	locale: ContractPdfLocale;
	provider: string;
	signers: readonly CertificateSigner[];
};
