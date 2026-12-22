import { z } from 'zod';
import { viewerContext } from './media-viewer.ts';
export const playbackClip = z.object({
	trainingId: z.uuidv7().optional(),
	versionId: z.uuid(),
	playlistVersionId: z.uuid().optional(),
});
export const playbackFile = z
	.string()
	.regex(/^(?:index\.m3u8|(?:low|high)(?:\.m3u8|-\d{5}\.ts)|poster\.jpg|captions\.vtt)$/u);
export const playbackParams = viewerContext.extend({ ticket: z.string().min(1).max(2048), file: playbackFile });
export const playbackSession = z.object({ path: z.string(), expiresAt: z.iso.datetime(), hasCaptions: z.boolean() });
export const playbackRenewal = playbackSession.pick({ expiresAt: true });
export type PlaybackSession = z.infer<typeof playbackSession>;
