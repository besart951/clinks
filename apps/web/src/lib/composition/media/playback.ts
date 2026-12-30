import { openRemotePlayback, renewPlayback, type PlayerContext, type MediaSession } from '../../data/media/playback.ts';

export async function openPlayback(
	ctx: PlayerContext,
	versionId: string,
	signal: AbortSignal,
	canPreviewDemo?: (id: string) => Promise<boolean>,
): Promise<MediaSession> {
	if (ctx.preview) return ctx.preview(versionId);
	if (!import.meta.env.VITE_API_URL) {
		if (!(await canPreviewDemo?.(versionId))) throw Error('unavailable');
		signal.throwIfAborted();
		const { exampleVideo } = await import('../../demo/media/examples.ts');
		signal.throwIfAborted();
		return { url: exampleVideo(versionId, ctx.example), expires: Date.now() + 30000, demo: true };
	}
	const origin = import.meta.env.VITE_API_URL.replace(/\/$/u, '');

	return openRemotePlayback(origin, ctx, versionId, signal);
}

export async function extendPlayback(
	current: MediaSession,
	versionId: string,
	signal: AbortSignal,
	canPreviewDemo?: (id: string) => Promise<boolean>,
) {
	if (current.demo) {
		if (!(await canPreviewDemo?.(versionId))) throw Error('unavailable');
		signal.throwIfAborted();
		return Date.now() + 30000;
	}

	return renewPlayback(current, signal);
}

export const playbackGateway = { open: openPlayback, renew: extendPlayback };
