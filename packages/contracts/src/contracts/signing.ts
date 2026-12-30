import { z } from 'zod';
import { contractSignerStatuses, contractTemplateKinds } from '@clinks/domain/contracts';
import { key, title, locale } from './common.ts';
import { documentJson } from './document.ts';
import { field, contractValues } from './fields.ts';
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
export type PublicContract = z.infer<typeof publicContract>;
export type Submit = z.infer<typeof submit>;
