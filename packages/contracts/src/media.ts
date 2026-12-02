import { z } from 'zod';
import { mediaScopes } from '@clinks/domain/media';

export const mediaScope = z.enum(mediaScopes);
export const mediaVersionView = z.object({
	id: z.uuid(),
	assetId: z.uuid(),
	scope: mediaScope,
	title: z.string(),
	language: z.string(),
	durationSeconds: z.number().int().positive(),
});
