import type { Permission, ModuleKey } from '../access/modules.ts';
import type {
	ContractAuditEventId,
	ContractId,
	ContractSignerId,
	ContractTemplateId,
	ContractTemplateVersionId,
	PartyId,
} from '../shared/ids.ts';

export const contractScopes = ['general', 'physio', 'spitex', 'hr', 'finance'] as const;
export type ContractScope = (typeof contractScopes)[number];
export const contractScopeAccess = {
	general: { read: 'contacts.read', write: 'contacts.write', module: null },
	physio: { read: 'physio.read', write: 'physio.write', module: 'physio' },
	spitex: { read: 'spitex.read', write: 'spitex.write', module: 'spitex' },
	hr: { read: 'team.manage', write: 'team.manage', module: null },
	finance: { read: 'finance.read', write: 'finance.write', module: 'finance' },
} as const satisfies Record<ContractScope, { read: Permission; write: Permission; module: ModuleKey | null }>;
export const contractTemplateKinds = ['editor', 'pdf_overlay'] as const;
export type ContractTemplateKind = (typeof contractTemplateKinds)[number];
export const signingOrders = ['parallel', 'sequential'] as const;
export type SigningOrder = (typeof signingOrders)[number];
export const contractFieldTypes = ['signature', 'initials', 'date', 'place', 'text', 'checkbox'] as const;
export type ContractFieldType = (typeof contractFieldTypes)[number];
export const contractSignerStatuses = ['waiting', 'pending', 'signed', 'declined', 'revoked'] as const;
export type ContractSignerStatus = (typeof contractSignerStatuses)[number];
export const contractStatuses = ['pending', 'partially_signed', 'signed', 'declined', 'revoked', 'expired'] as const;
export type ContractStatus = (typeof contractStatuses)[number];
export const contractAuditEvents = [
	'issued',
	'sent',
	'viewed',
	'otp_verified',
	'signed',
	'declined',
	'revoked',
	'reminded',
	'sealed',
] as const;
export type ContractEventType = (typeof contractAuditEvents)[number];
export type ContractOverlay = { pageIndex: number; xPct: number; yPct: number; widthPct: number; heightPct: number };
export type ContractFieldDefinition = {
	id: string;
	type: ContractFieldType;
	roleKey: string;
	label: string;
	required: boolean;
	placeholder?: string;
	overlay?: ContractOverlay;
};
export type ContractSignerRole = {
	key: string;
	label: string;
	kind: 'external' | 'practice';
	order: number;
	required: boolean;
};
export type VectorSignatureStrokes = { kind: 'drawn'; strokes: { x: number; y: number }[][] };
export type TypedSignature = { kind: 'typed'; name: string };
export type ContractFieldValue = string | boolean | VectorSignatureStrokes | TypedSignature;
export type ContractFieldValues = Record<string, ContractFieldValue>;
export type ContractDocumentNode = {
	type: string;
	text?: string;
	marks?: { type: string; attrs?: Record<string, unknown> }[];
	attrs?: Record<string, unknown>;
	content?: ContractDocumentNode[];
};
export type ContractDocument = ContractDocumentNode & { type: 'doc' };
export type ContractTemplate = {
	id: ContractTemplateId;
	scope: ContractScope;
	kind: ContractTemplateKind;
	title: string;
	description: string;
	locale: 'de-CH' | 'en-US';
	signingOrder: SigningOrder;
	requireOtp: boolean;
	defaultExpiryHours: number;
	allowRecipientDecline: boolean;
	currentVersionId: ContractTemplateVersionId | null;
	archived: boolean;
	revision: number;
};
export type ContractTemplateVersion = {
	id: ContractTemplateVersionId;
	templateId: ContractTemplateId;
	versionNumber: number;
	documentJson: ContractDocument | null;
	signerRoles: ContractSignerRole[];
	fields: ContractFieldDefinition[];
};
export type ContractRecord = {
	id: ContractId;
	scope: ContractScope;
	kind: ContractTemplateKind;
	title: string;
	partyId: PartyId;
	templateVersionId: ContractTemplateVersionId | null;
	status: ContractStatus;
	expiresAt: string;
	completedAt: string | null;
};
export type ContractSigner = {
	id: ContractSignerId;
	roleKey: string;
	roleLabel: string;
	kind: 'external' | 'practice';
	signingOrder: number;
	required: boolean;
	status: ContractSignerStatus;
	signerName: string;
	signerEmail: string | null;
};
export type ContractAuditEvent = {
	id: ContractAuditEventId;
	contractId: ContractId;
	signerId: ContractSignerId | null;
	eventType: ContractEventType;
	createdAt: string;
};
// Only these terms come from the issuer. Identity and practice data stay server-owned.
