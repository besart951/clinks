import { grantSources } from '@clinks/domain/media-access';
import { z } from 'zod';
const base = { operationId: z.uuid(), grantId: z.uuid() };
const versionTarget = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('video'), id: z.uuid() }),
	z.object({ kind: z.literal('playlist'), id: z.uuid() }),
]);
export const mediaGrantCommand = z.discriminatedUnion('action', [
	z.object({
		...base,
		action: z.literal('issue'),
		source: z.enum(grantSources),
		sourceId: z.uuid(),
		viewerId: z.uuid(),
		target: versionTarget,
		startsAt: z.iso.datetime(),
		endsAt: z.iso.datetime(),
	}),
	z.object({ ...base, action: z.literal('extend'), revision: z.int().positive(), endsAt: z.iso.datetime() }),
	z.object({ ...base, action: z.literal('revoke'), revision: z.int().positive() }),
]);
export type MediaGrantCommand = z.infer<typeof mediaGrantCommand>;
