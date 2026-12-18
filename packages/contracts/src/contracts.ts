import { z } from 'zod';
import {
	contractScopes,
	contractTerms,
	contractTemplateKinds,
	contractFieldTypes,
	signingOrders,
	contractStatuses,
	contractSignerStatuses,
	contractAuditEvents,
	type ContractDocument,
} from '@clinks/domain/contracts';

const id = z.uuid();
const title = z.string().trim().min(1).max(160);
const short = z.string().trim().max(300);
const key = z
	.string()
	.regex(/^[a-zA-Z0-9_-]{1,80}$/u)
	.refine((s) => !['constructor', 'prototype', '__proto__'].includes(s));
export const contractScope = z.enum(contractScopes);
const locale = z.enum(['de-CH', 'en-US']);
const signature = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('typed'), name: z.string().trim().min(1).max(120) }),
	z
		.object({
			kind: z.literal('drawn'),
			strokes: z
				.array(
					z
						.array(z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }))
						.min(1)
						.max(4000),
				)
				.min(1)
				.max(96),
		})
		.refine((s) => s.strokes.reduce((n, line) => n + line.length, 0) <= 4000),
]);
export const contractValues = z.record(key, z.union([z.string().max(2000), z.boolean(), signature]));
const overlay = z
	.object({
		pageIndex: z.int().min(0).max(49),
		xPct: z.number().min(0).max(100),
		yPct: z.number().min(0).max(100),
		widthPct: z.number().positive().max(100),
		heightPct: z.number().positive().max(100),
	})
	.refine((r) => r.xPct + r.widthPct <= 100.001 && r.yPct + r.heightPct <= 100.001);
export const field = z.object({
	id: key,
	type: z.enum(contractFieldTypes),
	roleKey: key,
	label: title,
	required: z.boolean(),
	placeholder: short.optional(),
	overlay: overlay.optional(),
});
export const signerRole = z.object({
	key,
	label: title,
	kind: z.enum(['external', 'practice']),
	order: z.int().min(1).max(100),
	required: z.boolean(),
});
const scalar = z.union([z.string().max(1000), z.number(), z.boolean(), z.null()]);
const attrs = z
	.record(z.string().max(64), z.union([scalar, z.array(scalar).max(32)]))
	.refine((a) => Object.keys(a).length <= 32);
export const documentLayout = z.object({
	margin: z.number().min(18).max(140).optional(),
	header: z.string().max(300).optional(),
	footer: z.boolean().optional(),
	showLogo: z.boolean().optional(),
});
const mark = z.strictObject({ type: z.enum(['bold', 'italic', 'underline']), attrs: attrs.optional() });
const nodeKinds = [
	'doc',
	'heading',
	'paragraph',
	'text',
	'bulletList',
	'orderedList',
	'listItem',
	'table',
	'tableRow',
	'tableHeader',
	'tableCell',
	'horizontalRule',
	'pageBreak',
	'hardBreak',
	'contractField',
	'placeholder',
] as const;
const documentNode = z.strictObject({
	type: z.enum(nodeKinds),
	text: z.string().max(100000).optional(),
	attrs: attrs.optional(),
	marks: z.array(mark).max(8).optional(),
	content: z.array(z.unknown()).max(5000).optional(),
});
// Validate the tree iteratively so a deeply nested untrusted document cannot exhaust the server stack.
export const documentJson = z
	.object({
		type: z.literal('doc'),
		attrs: attrs.refine((a) => documentLayout.safeParse(a).success).optional(),
		content: z.array(z.unknown()).max(5000),
	})
	.superRefine((doc, ctx) => {
		const pending = doc.content.map((node) => ({ node, depth: 1 }));
		let count = 0;
		while (pending.length) {
			const next = pending.pop()!;
			const n = documentNode.safeParse(next.node);
			if (!n.success || ++count > 5000 || next.depth > 30 || (n.data.type === 'text' && !n.data.text)) {
				ctx.addIssue({ code: 'custom', message: 'Invalid document tree' });
				return;
			}
			if (n.data.content) for (const child of n.data.content) pending.push({ node: child, depth: next.depth + 1 });
		}
	})
	.transform((d) => d as ContractDocument);
export const versionInput = z
	.object({
		requestId: id.optional(),
		documentJson: documentJson.nullable(),
		signerRoles: z.array(signerRole).min(1).max(20),
		fields: z.array(field).min(1).max(250),
	})
	.superRefine((v, c) => {
		const roles = new Set(v.signerRoles.map((r) => r.key));
		if (
			roles.size !== v.signerRoles.length ||
			!v.signerRoles.some((r) => r.required) ||
			new Set(v.fields.map((f) => f.id)).size !== v.fields.length ||
			v.fields.some((f) => !roles.has(f.roleKey)) ||
			v.signerRoles.some(
				(r) => r.required && !v.fields.some((f) => f.roleKey === r.key && f.type === 'signature' && f.required),
			)
		)
			c.addIssue({ code: 'custom', message: 'Invalid field or role assignment' });
	});
export const templateInput = z.object({
	requestId: id.optional(),
	scope: contractScope,
	kind: z.enum(contractTemplateKinds),
	title,
	description: z.string().max(2000).default(''),
	locale: locale.default('de-CH'),
	signingOrder: z.enum(signingOrders).default('parallel'),
	requireOtp: z.boolean().default(false),
	defaultExpiryHours: z.int().min(1).max(720).default(168),
	allowRecipientDecline: z.boolean().default(true),
});
export const templatePatch = templateInput
	.omit({ scope: true, kind: true, requestId: true })
	.partial()
	.extend({ revision: z.int().positive(), archived: z.boolean().optional() });
export const starterSelection = z.object({ locale, keys: z.array(key).min(1).max(64) });
export type StarterSelection = z.infer<typeof starterSelection>;
export const templateDto = templateInput.omit({ requestId: true }).extend({
	id,
	revision: z.int(),
	currentVersionId: id.nullable(),
	currentVersionNumber: z.int().nullable(),
	starterKey: z.string().nullable().optional(),
	archived: z.boolean(),
});
export const versionDto = z.object({
	id,
	templateId: id,
	versionNumber: z.int(),
	documentJson: documentJson.nullable(),
	signerRoles: z.array(signerRole),
	fields: z.array(field),
	basePdfPageCount: z.int().nullable(),
	basePdfSha256: z.string().nullable(),
});
export const templateDetail = templateDto.extend({
	cancellationHours: z.int().optional(),
	version: versionDto.nullable(),
});
export const issueSigner = z.object({
	roleKey: key,
	signerName: title,
	signerEmail: z.email().max(254).optional(),
	partyId: id.optional(),
	userId: id.optional(),
});
export const submit = z.object({
	place: z.string().trim().min(1).max(120),
	values: contractValues,
	consent: z.literal(true),
});
export const practiceSignature = z.object({
	roleKey: key,
	place: z.string().trim().min(1).max(120),
	values: contractValues.default({}),
	useSavedSignature: z.boolean().default(false),
});
export const issueContract = z.object({
	requestId: id,
	templateId: id,
	partyId: id,
	documentJsonOverride: documentJson.optional(),
	terms: z.partialRecord(z.enum(contractTerms), z.string().trim().min(1).max(1000)).optional(),
	delivery: z.enum(['email', 'link', 'kiosk']),
	signers: z.array(issueSigner).min(1).max(20),
	practiceSignature: practiceSignature.optional(),
	linkDocument: z.boolean().default(false),
});
export const issued = z.object({ id, links: z.array(z.object({ roleKey: key, url: z.url() })) });
export const contractDto = z.object({
	id,
	partyId: id,
	scope: contractScope,
	kind: z.enum(contractTemplateKinds),
	title,
	locale,
	templateId: id.nullable(),
	templateVersionId: id.nullable(),
	status: z.enum(contractStatuses),
	expiresAt: z.iso.datetime(),
	createdAt: z.iso.datetime(),
	completedAt: z.iso.datetime().nullable(),
});
export const signerDto = z.object({
	id,
	roleKey: key,
	roleLabel: title,
	kind: z.enum(['external', 'practice']),
	required: z.boolean(),
	signingOrder: z.int(),
	signerName: z.string(),
	signerEmail: z.string().nullable(),
	status: z.enum(contractSignerStatuses),
	signedAt: z.iso.datetime().nullable(),
	place: z.string().nullable(),
});
export const contractDetail = contractDto.extend({
	requireOtp: z.boolean(),
	declineReason: z.string().nullable(),
	fields: z.array(field),
	documentJson: documentJson.nullable(),
	signers: z.array(signerDto),
	links: issued.shape.links,
	auditEvents: z.array(
		z.object({ id, eventType: z.enum(contractAuditEvents), createdAt: z.iso.datetime(), signerId: id.nullable() }),
	),
});
export const publicContract = z.discriminatedUnion('state', [
	z.object({ state: z.literal('waiting') }),
	z.object({
		state: z.literal('otp'),
		otpRequired: z.literal(true),
		practiceName: z.string(),
		title,
		maskedEmail: z.string(),
	}),
	z.object({ state: z.literal('signed'), sealedPdfAvailable: z.boolean(), signedAt: z.iso.datetime() }),
	z.object({
		state: z.literal('ready'),
		title,
		practiceName: z.string(),
		locale,
		kind: z.enum(contractTemplateKinds),
		roleKey: key,
		signerName: z.string(),
		documentJson: documentJson.nullable(),
		fields: z.array(field),
		otherValues: contractValues,
		signerRoles: z.array(z.object({ roleKey: key, roleLabel: title, status: z.enum(contractSignerStatuses) })),
		allowRecipientDecline: z.boolean(),
		expiresAt: z.iso.datetime(),
	}),
]);
export const signed = z.object({ signedAt: z.iso.datetime(), sealedPdfAvailable: z.boolean() });
export const decline = z.object({ reason: z.string().trim().max(500).optional() });
export const otp = z.object({ code: z.string().regex(/^\d{6}$/u), sessionId: z.uuid() });
export const otpSession = z.object({ proof: z.string().min(1).max(160) });
export const savedSignature = z.object({ signature });
export const docxResult = z.object({ documentJson, warnings: z.array(z.string()) });
export type IssueContract = z.infer<typeof issueContract>;
export type TemplateInput = z.infer<typeof templateInput>;
export type VersionInput = z.infer<typeof versionInput>;
export type TemplateDto = z.infer<typeof templateDto>;
export type ContractDto = z.infer<typeof contractDto>;
export type PublicContract = z.infer<typeof publicContract>;
export type Submit = z.infer<typeof submit>;
