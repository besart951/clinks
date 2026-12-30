import { z } from 'zod';
import {
	contractTerms,
	contractTemplateKinds,
	contractSignerStatuses,
	contractStatuses,
	contractAuditEvents,
} from '@clinks/domain/contracts';
import { contractScope, id, key, title, locale } from './common.ts';
import { documentJson } from './document.ts';
import { field } from './fields.ts';
import { practiceSignature } from './signing.ts';
export const issueSigner = z.object({
	roleKey: key,
	signerName: title,
	signerEmail: z.email().max(254).optional(),
	partyId: id.optional(),
	userId: id.optional(),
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
export type IssueContract = z.infer<typeof issueContract>;
export type ContractDto = z.infer<typeof contractDto>;
