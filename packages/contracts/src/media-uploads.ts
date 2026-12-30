import { z } from 'zod';
export { mediaScope } from './media.ts';

export { partBytes } from '@clinks/domain/media-parts';

export const mediaUploadInput = z
	.object({
		id: z.uuidv7(),
		assetId: z.uuidv7().optional(),
		title: z.string().trim().min(1).max(240),
		language: z.string().trim().min(2).max(35),
		mime: z.enum(['video/mp4', 'video/quicktime', 'video/webm']),
		sizeBytes: z
			.int()
			.min(1)
			.max(1024 * 1024 * 1024),
	})
	.strict();
export const mediaUploadState = z.enum(['uploading', 'queued', 'processing', 'failed', 'ready', 'expired']);
export const mediaUploadView = z.object({
	id: z.uuid(),
	assetId: z.uuid(),
	status: mediaUploadState,
	receivedParts: z.array(z.object({ n: z.int(), checksum: z.string() })),
	sizeBytes: z.int(),
	failure: z.enum(['invalid', 'processing']).nullable(),
});
export type MediaUploadInput = z.infer<typeof mediaUploadInput>;
export type MediaUploadView = z.infer<typeof mediaUploadView>;
export type MediaUploadState = z.infer<typeof mediaUploadState>;
