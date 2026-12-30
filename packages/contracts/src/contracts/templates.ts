import { z } from 'zod';
import { contractTemplateKinds, signingOrders } from '@clinks/domain/contracts';
import { id, contractScope, title, locale, key } from './common.ts';
import { documentJson } from './document.ts';
import { field, signerRole } from './fields.ts';
export const versionInput = z
	.object({
		requestId: id.optional(),
		expectedRevision: z.int().positive().optional(),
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

// Keep defaults exclusively on creation. A partial update must never supply an
// omitted signature policy, expiry, locale or description.
const editable = {
	title,
	description: z.string().max(2000),
	locale,
	signingOrder: z.enum(signingOrders),
	requireOtp: z.boolean(),
	defaultExpiryHours: z.int().min(1).max(720),
	allowRecipientDecline: z.boolean(),
};

export const templateInput = z.object({
	requestId: id.optional(),
	scope: contractScope,
	kind: z.enum(contractTemplateKinds),
	title,
	description: editable.description.default(''),
	locale: locale.default('de-CH'),
	signingOrder: editable.signingOrder.default('parallel'),
	requireOtp: editable.requireOtp.default(false),
	defaultExpiryHours: editable.defaultExpiryHours.default(168),
	allowRecipientDecline: editable.allowRecipientDecline.default(true),
});

export const templatePatch = z
	.object(editable)
	.partial()
	.extend({ revision: z.int().positive(), archived: z.boolean().optional() });
export type TemplatePatch = z.infer<typeof templatePatch>;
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
export type TemplateInput = z.infer<typeof templateInput>;
export type VersionInput = z.infer<typeof versionInput>;
export type TemplateDto = z.infer<typeof templateDto>;
