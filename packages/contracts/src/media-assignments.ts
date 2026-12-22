import { viewerTranslations, mediaCover } from './media-editorial.ts';
import { z } from 'zod';
import { viewerContext } from './media-viewer.ts';
import { mediaScope } from './media.ts';
const id = z.uuid();
export const planOwner = z.object({ scope: mediaScope, recipientId: id });
export const planItem = planOwner.extend({ planId: id });
export const portalPlan = viewerContext.extend({ planId: id });
export const target = z.strictObject({ kind: z.enum(['video', 'playlist']), id });
export type PlanTarget = z.infer<typeof target>;
export const newPlan = z.strictObject({
	operationId: id,
	planId: id,
	targets: z
		.array(target)
		.min(1)
		.max(24)
		.refine((items) => new Set(items.map((t) => t.id)).size === items.length),
	instruction: z.string().trim().max(4000),
	startsOn: z.iso.date(),
	through: z.iso.date(),
	replaces: z.strictObject({ planId: id, revision: z.int().positive() }).optional(),
});
export type NewPlan = z.infer<typeof newPlan>;
export const playlistUpdates = z.object({
	items: z.array(
		z.object({
			planId: id,
			recipientId: id,
			revision: z.int().positive(),
			title: z.string(),
			through: z.iso.date(),
			previous: id,
		}),
	),
	cursor: id.optional(),
});
export type PlaylistUpdates = z.infer<typeof playlistUpdates>;
export const changePlan = z.discriminatedUnion('action', [
	z.strictObject({
		operationId: id,
		action: z.literal('updatePlaylist'),
		revision: z.int().positive(),
		previous: id,
		next: id,
	}),
	z.strictObject({ operationId: id, action: z.literal('extend'), revision: z.int().positive(), through: z.iso.date() }),
	z.strictObject({ operationId: id, action: z.literal('revoke'), revision: z.int().positive() }),
	z.strictObject({ operationId: id, action: z.literal('resend'), revision: z.int().positive() }),
]);
export type ChangePlan = z.infer<typeof changePlan>;
export const clip = z.object({
	versionId: id,
	cover: mediaCover.nullish(),
	translations: viewerTranslations,
	title: z.string(),
	instructions: z.string(),
	playlistVersionId: id.nullable(),
	entryId: z.uuidv7().optional(),
	pauseSeconds: z.int(),
	repetitions: z.int(),
});
export const openTraining = z.strictObject({
	resumeId: z.uuidv7().optional(),
	access: z.enum(['personal', 'subscription']).optional(),
});
export const planPosition = z.strictObject({
	trainingId: z.uuidv7().optional(),
	index: z.int().nonnegative().max(4799),
	seconds: z.number().nonnegative().max(86400),
});
export const option = target.extend({
	cover: mediaCover.nullish(),
	translations: viewerTranslations,
	title: z.string(),
});
export const planView = z.object({
	resumeOnly: z.boolean().optional(),
	resumeClip: clip.optional(),
	trainingId: z.uuidv7().optional(),
	access: z.enum(['personal', 'subscription']).optional(),
	id,
	revision: z.int().positive(),
	startsOn: z.iso.date(),
	through: z.iso.date(),
	revoked: z.boolean(),
	instruction: z.string(),
	targets: z.array(option),
	clips: z.array(clip),
	position: planPosition.nullable(),
});
export type PlanView = z.infer<typeof planView>;
export const planDesk = z.object({
	verified: z.boolean(),
	enabled: z.boolean(),
	addresses: z.array(z.email()),
	options: z.array(option),
	plans: z.array(planView),
	minDays: z.int(),
	defaultDays: z.int(),
	maxDays: z.int(),
	today: z.iso.date(),
});
export type PlanDesk = z.infer<typeof planDesk>;
