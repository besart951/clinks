import type {
	DemoPermission,
	MediaSession,
	PlaybackGateway,
	PlayerContext,
	PlayerClip,
	PlayerPosition,
} from '../../data/media/playback.ts';
import { PlaybackLease } from './playback-lease.ts';

export interface PlaybackQueue {
	context: PlayerContext;
	clips: readonly PlayerClip[];
	canPreviewDemo?: DemoPermission;
}

export function playbackScope(ctx: PlayerContext) {
	return JSON.stringify([ctx.tenantId, ctx.scope, ctx.trainingId, ctx.playlistVersionId, !!ctx.preview, !!ctx.editing]);
}

export function resumeClip(clips: readonly PlayerClip[], start?: PlayerPosition) {
	if (!start) return { index: 0, seconds: 0 };
	const index =
		start.index !== undefined && clips[start.index]?.versionId === start.versionId
			? start.index
			: clips.findIndex((c) => c.versionId === start.versionId);
	return index < 0 ? { index: 0, seconds: 0 } : { index, seconds: start.seconds };
}

function target(ctx: PlayerContext, clip: PlayerClip) {
	const context = {
		...ctx,
		example: clip.example,
		playlistVersionId:
			clip.playlistVersionId === undefined ? ctx.playlistVersionId : (clip.playlistVersionId ?? undefined),
	};
	const key = JSON.stringify([playbackScope(context), clip.versionId, clip.example]);
	return { context, versionId: clip.versionId, key };
}

/** Keep at most one prepared session. A grant is valid for its training, tenant, playlist and clip. */
export class PlaybackQueueAccess {
	#active?: PlaybackLease;
	#prepared?: { key: string; session: MediaSession };
	constructor(
		private readonly gateway: PlaybackGateway,
		private readonly now: () => number = Date.now,
	) {}

	select(queue: Pick<PlaybackQueue, 'context' | 'canPreviewDemo'>, clip: PlayerClip, unavailable: () => void) {
		this.#active?.close();
		const { context, canPreviewDemo } = queue;
		const active = target(context, clip);
		const lease = new PlaybackLease(
			(session, signal) => this.gateway.renew(session, active.versionId, signal, canPreviewDemo),
			() => {
				this.#prepared = undefined;
				unavailable();
			},
			this.now,
		);
		this.#active = lease;
		const cached = this.#prepared;
		this.#prepared = undefined;
		const open = (item: ReturnType<typeof target>) =>
			this.gateway.open(item.context, item.versionId, lease.signal, canPreviewDemo);
		let preparing = false;

		const load = async () => {
			const current =
				cached?.key === active.key && cached.session.expires > this.now() + 10000 ? cached.session : await open(active);
			if (!context.preview) lease.start(current);
			lease.signal.throwIfAborted();
			return current;
		};

		const prepare = async (next: PlayerClip) => {
			if (preparing || lease.signal.aborted || context.preview) return;
			preparing = true;
			const request = target(context, next);
			try {
				const session = await open(request);
				if (!lease.signal.aborted) this.#prepared = { key: request.key, session };
			} catch {
				// Selection will request access again. Keep playing the current clip.
			}
		};
		return { lease, load, prepare };
	}
}
