import { playbackSession, playbackRenewal } from '@clinks/contracts/media-playback';
import type { ViewerContext } from '@clinks/contracts/media-viewer';

export type PlayerContext = ViewerContext & {
	trainingId?: string;
	example?: number;
	editing?: boolean;
	preview?: (source: string) => MediaSession;
	playlistVersionId?: string;
};
export type PlayerClip = {
	example?: number;
	cover?: string | null;
	versionId: string;
	title: string;
	playlistVersionId?: string | null;
	instructions?: string | null;
	pauseSeconds?: number;
	repetitions?: number;
	language?: string;
};
export type PlayerPosition = { versionId: string; seconds: number; index?: number };
export type MediaSession = {
	authorize?: () => Promise<string | null>;
	url: string;
	captions?: string;
	poster?: string;
	expires: number;
	demo: boolean;
};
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
		const { exampleVideo } = await import('../demo/media-examples.ts');
		return { url: exampleVideo(versionId, ctx.example), expires: Date.now() + 30000, demo: true };
	}
	const origin = import.meta.env.VITE_API_URL.replace(/\/$/u, '');
	const base = origin + '/public/media/' + encodeURIComponent(ctx.tenantId) + '/' + ctx.scope + '/play';
	const response = await fetch(base, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', 'X-Clinks-Client': 'web' },
		body: JSON.stringify({ trainingId: ctx.trainingId, versionId, playlistVersionId: ctx.playlistVersionId }),
		credentials: 'include',
		cache: 'no-store',
		referrerPolicy: 'no-referrer',
		signal,
	});
	if (!response.ok) throw Error('unavailable');
	const session = playbackSession.parse(await response.json());
	const path = origin + session.path;
	return {
		url: path + 'index.m3u8',
		captions: session.hasCaptions ? path + 'captions.vtt' : undefined,
		poster: path + 'poster.jpg',
		expires: Date.parse(session.expiresAt),
		demo: false,
	};
}

/** Renew the directory-scoped cookie without replacing the video element's source or losing its buffer. */
export async function extendPlayback(
	current: MediaSession,
	versionId: string,
	signal: AbortSignal,
	canPreviewDemo?: (id: string) => Promise<boolean>,
) {
	if (current.demo) {
		if (!(await canPreviewDemo?.(versionId))) throw Error('unavailable');
		return Date.now() + 30000;
	}
	const response = await fetch(new URL('renew', current.url), {
		method: 'POST',
		headers: { 'X-Clinks-Client': 'web' },
		credentials: 'include',
		cache: 'no-store',
		referrerPolicy: 'no-referrer',
		signal,
	});
	if (!response.ok) throw Error('unavailable');
	return Date.parse(playbackRenewal.parse(await response.json()).expiresAt);
}
