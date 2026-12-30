import { vi, afterEach, it, expect } from 'vitest';
import type { PlaybackGateway, MediaSession, PlayerContext } from '../src/lib/data/media/playback.ts';
import { PlaybackQueueAccess, resumeClip } from '../src/lib/features/media/playback.ts';

const context: PlayerContext = {
	tenantId: 'practice',
	scope: 'physio',
	trainingId: 'today',
	playlistVersionId: 'playlist',
};
const first = { title: 'Warm up', versionId: 'one' };
const next = { title: 'Balance', versionId: 'two' };
function session(url: string): MediaSession {
	return { url, demo: false, expires: Date.now() + 30000 };
}
function setup() {
	vi.useFakeTimers();
	const open = vi
		.fn<PlaybackGateway['open']>()
		.mockImplementation(async (ctx, id) => session(ctx.trainingId + '/' + id));
	const renew = vi.fn<PlaybackGateway['renew']>().mockImplementation(async () => Date.now() + 30000);
	const failed = vi.fn();
	const queue = new PlaybackQueueAccess({ open, renew });
	const selected = queue.select({ context }, first, failed);
	return { failed, open, renew, queue, selected };
}
afterEach(() => {
	vi.useRealTimers();
});

it('resumes the right occurrence of a repeated clip and ignores missing positions', () => {
	expect(resumeClip([first, next, first], { versionId: first.versionId, index: 2, seconds: 12 })).toEqual({
		index: 2,
		seconds: 12,
	});
	expect(resumeClip([next, first], { versionId: first.versionId, index: 0, seconds: 7 })).toEqual({
		index: 1,
		seconds: 7,
	});
	expect(resumeClip([first], { versionId: 'old', seconds: 7 })).toEqual({ index: 0, seconds: 0 });
});
it('prepares once and reuses only the next authorised session', async () => {
	const { queue, selected, open, failed } = setup();
	await selected.load();
	await Promise.all([selected.prepare(next), selected.prepare(next)]);
	const choice = queue.select({ context }, next, failed);
	expect(selected.lease.signal.aborted).toBe(true);
	expect((await choice.load()).url).toBe('today/two');
	expect(open).toHaveBeenCalledTimes(2);
	choice.lease.close();
	expect(vi.getTimerCount()).toBe(0);
});
it.each([{ trainingId: 'tomorrow' }, { tenantId: 'other' }, { playlistVersionId: 'v2' }, { scope: 'spitex' as const }])(
	'rejects a prepared grant after a context change %o',
	async (patch) => {
		const { open, queue, selected, failed } = setup();
		await selected.load();
		await selected.prepare(next);
		const replacement = queue.select({ context: { ...context, ...patch } }, next, failed);
		await replacement.load();
		expect(open).toHaveBeenCalledTimes(3);
		expect(open.mock.calls.at(-1)?.[0]).toMatchObject(patch);
	},
);
it('does not reuse an unfinished preparation after leaving a clip', async () => {
	const { selected, failed, open, queue } = setup();
	await selected.load();
	const pending = Promise.withResolvers<MediaSession>();
	open.mockReturnValueOnce(pending.promise);
	const preparing = selected.prepare(next);
	selected.lease.close();
	expect(open.mock.calls[1][2].aborted).toBe(true);
	pending.resolve(session('stale'));
	await preparing;
	expect((await queue.select({ context }, next, failed).load()).url).toBe('today/two');
});
it('uses no expired grant and closes promptly when a renewal is still pending', async () => {
	const { renew, selected, failed } = setup();
	await selected.load();
	const pending = Promise.withResolvers<number>();
	renew.mockReturnValueOnce(pending.promise);
	await vi.advanceTimersByTimeAsync(23000);
	await selected.lease.renew();
	expect(renew).toHaveBeenCalledOnce();
	await vi.advanceTimersByTimeAsync(7000);
	expect(selected.lease.signal.aborted).toBe(true);
	expect(failed).toHaveBeenCalledOnce();
	pending.resolve(Date.now() + 30000);
	await vi.advanceTimersByTimeAsync(60000);
	expect(renew).toHaveBeenCalledOnce();
	expect(failed).toHaveBeenCalledOnce();
	expect(vi.getTimerCount()).toBe(0);
});
it('does not extend an expired lease after a suspended tab wakes up', async () => {
	const { renew, selected, failed } = setup();
	await selected.load();
	vi.setSystemTime(Date.now() + 31000);
	await selected.lease.renew();
	expect(renew).not.toHaveBeenCalled();
	expect(failed).toHaveBeenCalledOnce();
});
it('cancels both timers and a late open without reporting a failure on the new clip', async () => {
	const { selected, failed, open, queue } = setup();
	const pending = Promise.withResolvers<MediaSession>();
	open.mockReturnValueOnce(pending.promise);
	const loading = selected.load();
	const active = queue.select({ context }, next, failed);
	pending.resolve(session('old'));
	await expect(loading).rejects.toHaveProperty('name', 'AbortError');
	selected.lease.fail();
	await active.load();
	await vi.advanceTimersByTimeAsync(35000);
	expect(failed).not.toHaveBeenCalled();
	expect(active.lease.signal.aborted).toBe(false);
	active.lease.close();
	expect(vi.getTimerCount()).toBe(0);
});
