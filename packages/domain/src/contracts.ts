import { unreachable } from './unreachable.ts';
import type { Permission, ModuleKey } from './modules.ts';
import type {
	ContractAuditEventId,
	ContractId,
	ContractSignerId,
	ContractTemplateId,
	ContractTemplateVersionId,
	PartyId,
} from './ids.ts';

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

/** An online booking supplies the patient's verified identity for exactly one required external signer. */
export function bookingContractSigner(roles: readonly ContractSignerRole[], document?: ContractDocument | null) {
	if (requiredContractTerms(document).some((key) => key !== 'booking.cancellationHours')) return null;
	const required = roles.filter((role) => role.required);
	return required.length === 1 && required[0].kind === 'external' ? required[0] : null;
}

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
export const contractTerms = [
	'booking.cancellationHours',
	'care.startDate',
	'care.referencePerson',
	'care.patientContribution',
	'pricing.hourlyRate',
	'physio.referringDoctor',
	'employee.workload',
	'terms.contact',
	'terms.duration',
	'terms.price',
	'terms.payment',
	'terms.schedule',
	'terms.access',
	'terms.services',
	'terms.emergency',
	'terms.minimum',
	'terms.inventory',
	'terms.handover',
	'terms.return',
	'terms.recipients',
	'terms.purpose',
	'terms.data',
	'terms.channel',
	'terms.representative',
	'terms.plan',
	'terms.limit',
	'terms.coverage',
	'terms.termination',
	'terms.retention',
	'terms.transfer',
] as const;
export type ContractTerm = (typeof contractTerms)[number];
export type ContractTerms = Partial<Record<ContractTerm, string>>;
export const contractPlaceholders = [
	'practice.name',
	'practice.address',
	'practice.phone',
	'practice.uid',
	'practice.email',
	'party.firstName',
	'party.lastName',
	'party.salutation',
	'party.birthDate',
	'party.email',
	'party.phone',
	'party.address',
	'party.ahv',
	'party.insurer',
	'issuer.name',
	'issue.date',
	...contractTerms,
] as const;
export type ContractPlaceholderContext = Partial<Record<(typeof contractPlaceholders)[number], string>>;
export function requiredContractTerms(document?: ContractDocument | null): ContractTerm[] {
	const keys = new Set<ContractTerm>();
	function collect(node: ContractDocumentNode) {
		if (node.type === 'placeholder') {
			const term = contractTerms.find((key) => key === node.attrs?.key);
			if (term) keys.add(term);
		}
		for (const child of node.content ?? []) collect(child);
	}
	if (document) collect(linkContractPlaceholders(document));
	return [...keys];
}
export function completeContractTerms(document: ContractDocument | null | undefined, values: ContractTerms = {}) {
	const keys = requiredContractTerms(document);
	return (
		keys.length === Object.keys(values).length &&
		keys.every((key) => {
			const value = values[key]?.trim();
			if (key === 'booking.cancellationHours')
				return !!value && /^(0|[1-9][0-9]{0,2})$/u.test(value) && Number(value) <= 168;
			if (key === 'pricing.hourlyRate') return !!value && /^[0-9]{1,6}([.,][0-9]{1,2})?$/u.test(value);
			return !!value && !value.includes('{{') && value.length <= 1000;
		})
	);
}
function placeholderValue(key: string, context: ContractPlaceholderContext): string | undefined {
	const supported = contractPlaceholders.find((value) => value === key);
	return supported ? (context[supported] ?? '') : undefined;
}
/** Replace only visible text and explicit placeholder nodes; never interpolate attributes, marks, or field identifiers. */
export function resolveContractPlaceholders(
	document: ContractDocument,
	context: ContractPlaceholderContext,
): ContractDocument {
	function resolve(node: ContractDocumentNode): ContractDocumentNode {
		if (node.type === 'placeholder' && typeof node.attrs?.key === 'string')
			return {
				type: 'text',
				text: placeholderValue(node.attrs.key, context) ?? '',
				...(node.marks ? { marks: node.marks } : {}),
			};
		if (node.type === 'text' && node.text !== undefined)
			return {
				...node,
				text: node.text.replace(
					/\{\{\s*([\w.]+)\s*\}\}/gu,
					(match, key: string) => placeholderValue(key, context) ?? match,
				),
			};
		return node.content
			? { ...node, content: node.content.map(resolve).filter((child) => child.type !== 'text' || child.text) }
			: node;
	}
	return { ...document, content: document.content?.map(resolve) };
}
/**
 * Turns `{{key}}` written in text (typed, imported from Word, starter texts) into placeholder nodes, so the editor
 * shows a named chip instead of code. Unknown keys stay text; marks carry over to the chip.
 */
export function linkContractPlaceholders<T extends ContractDocumentNode>(node: T): T {
	if (!node.content) return node;
	const content = node.content.flatMap((child): ContractDocumentNode[] => {
		if (child.type !== 'text' || !child.text?.includes('{{')) return [linkContractPlaceholders(child)];
		const parts: ContractDocumentNode[] = [];
		let rest = 0;
		const marks = child.marks ? { marks: child.marks } : {};
		for (const match of child.text.matchAll(/\{\{\s*([\w.]+)\s*\}\}/gu)) {
			const key = contractPlaceholders.find((value) => value === match[1]);
			if (!key) continue;
			if (match.index > rest) parts.push({ ...child, text: child.text.slice(rest, match.index) });
			parts.push({ type: 'placeholder', attrs: { key }, ...marks });
			rest = match.index + match[0].length;
		}
		if (rest === 0) return [child];
		if (rest < child.text.length) parts.push({ ...child, text: child.text.slice(rest) });
		return parts;
	});
	return { ...node, content };
}
export const contractTextDocument = (body: string): ContractDocument =>
	linkContractPlaceholders({
		type: 'doc',
		content: body
			.split(/\r?\n/u)
			.map((text) => (text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' })),
	});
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
const cleanText = (value: unknown, max: number) =>
	typeof value === 'string' && value.trim().length > 0 && value.length <= max;
function validSignature(value: ContractFieldValue): boolean {
	if (typeof value !== 'object' || !value) return false;
	if (value.kind === 'typed') return cleanText(value.name, 120);
	if (value.kind !== 'drawn' || !Array.isArray(value.strokes) || value.strokes.length > 96) return false;
	let total = 0,
		ink = false;
	for (const line of value.strokes) {
		if (!Array.isArray(line) || !line.length || (total += line.length) > 4000) return false;
		for (const point of line) {
			if (!point || ![point.x, point.y].every((x) => Number.isFinite(x) && x >= 0 && x <= 1)) return false;
			if (Math.abs(point.x - line[0].x) + Math.abs(point.y - line[0].y) > 0.003) ink = true;
		}
	}
	return ink;
}
function validField(field: ContractFieldDefinition, value: ContractFieldValue): boolean {
	switch (field.type) {
		case 'signature':
			return validSignature(value);
		case 'initials':
			return cleanText(value, 12) || validSignature(value);
		case 'checkbox':
			return typeof value === 'boolean' && (!field.required || value);
		case 'date':
			return (
				typeof value === 'string' &&
				/^\d{4}-\d{2}-\d{2}$/u.test(value) &&
				new Date(value + 'T00:00:00Z').toJSON()?.slice(0, 10) === value
			);
		case 'place':
			return cleanText(value, 120);
		case 'text':
			return cleanText(value, 2000);
		default:
			return unreachable(field.type);
	}
}
/** Reports missing, invalid and foreign fields. No other role's data may be written. */
export function validateSignerSubmission(
	fields: readonly ContractFieldDefinition[],
	roleKey: string,
	submission: ContractFieldValues,
): string[] {
	const assigned = fields.filter((f) => f.roleKey === roleKey);
	const invalid = Object.keys(submission).filter((id) => !assigned.some((f) => f.id === id));
	for (const field of assigned) {
		if (Object.hasOwn(submission, field.id) ? !validField(field, submission[field.id]) : field.required)
			invalid.push(field.id);
	}
	return invalid;
}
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
