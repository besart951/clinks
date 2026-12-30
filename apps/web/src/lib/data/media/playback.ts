import { playbackSession, playbackRenewal } from '@clinks/contracts/media-playback';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import type { VideoSource } from '../../platform/video-playback.ts';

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
export type MediaSession = VideoSource & {
	captions?: string;
	poster?: string;
	expires: number;
};
export async function openRemotePlayback(
	origin: string,
	ctx: PlayerContext,
	versionId: string,
	signal: AbortSignal,
): Promise<MediaSession> {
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
export async function renewPlayback(current: MediaSession, signal: AbortSignal) {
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

export type DemoPermission = (id: string) => Promise<boolean>;
export interface PlaybackGateway {
	open(
		context: PlayerContext,
		versionId: string,
		signal: AbortSignal,
		permission?: DemoPermission,
	): Promise<MediaSession>;
	renew(current: MediaSession, versionId: string, signal: AbortSignal, permission?: DemoPermission): Promise<number>;
}
