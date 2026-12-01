import { z } from 'zod';

const uuid = z.uuid();

/** Request payload for atomically merging `mergeId` into `keepId` on the server. */
export const mergePartiesInput = z
	.strictObject({
		keepId: uuid,
		mergeId: uuid,
	})
	.refine((value) => value.keepId !== value.mergeId, {
		error: 'error.validation',
		path: ['mergeId'],
	});

export type MergePartiesInput = z.infer<typeof mergePartiesInput>;

export const mergePartiesResponse = z.object({
	partyId: uuid,
	mergedId: uuid,
});

export type MergePartiesResponse = z.infer<typeof mergePartiesResponse>;
