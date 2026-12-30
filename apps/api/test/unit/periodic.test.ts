import { afterEach, expect, it, vi } from 'vitest';
import { startJobs } from '../../src/runtime/periodic.ts';
import { shutdownOnce } from '../../src/runtime/shutdown.ts';

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

it('skips overlapping ticks on the same job and keeps unrelated jobs on schedule', async () => {
	vi.useFakeTimers();
	const pending = Promise.withResolvers<void>();
	const first = vi.fn(() => pending.promise);
	const second = vi.fn(async () => 1);
	const stop = startJobs([
		{ run: first, everyMs: 200, immediate: true, failure: { event: 'slow' } },
		{ run: second, everyMs: 200, failure: { event: 'periodic' } },
	]);
	await vi.advanceTimersByTimeAsync(0);
	expect(first).toHaveBeenCalledOnce();
	expect(second).not.toHaveBeenCalled();
	await vi.advanceTimersByTimeAsync(600);
	expect(first).toHaveBeenCalledOnce();
	expect(second).toHaveBeenCalledTimes(3);
	pending.resolve();
	await vi.advanceTimersByTimeAsync(200);
	expect(first).toHaveBeenCalledTimes(2);
	expect(second).toHaveBeenCalledTimes(4);
	await stop();
	await vi.advanceTimersByTimeAsync(2000);
	expect(first).toHaveBeenCalledTimes(2);
	expect(second).toHaveBeenCalledTimes(4);
});

it('recovers from a thrown or rejected job and logs only the source and error type', async () => {
	vi.useFakeTimers();
	const log = vi.spyOn(console, 'error').mockImplementation(() => {});
	const run = vi
		.fn<() => Promise<void>>()
		.mockImplementationOnce(() => {
			throw new TypeError('payload');
		})
		.mockRejectedValueOnce(null)
		.mockResolvedValue(undefined);
	const failure = { event: 'mail.schedule_failed', job: 'campaigns' };
	const stop = startJobs([{ run, everyMs: 50, failure }]);
	await vi.advanceTimersByTimeAsync(150);
	await stop();
	expect(run).toHaveBeenCalledTimes(3);
	expect(log.mock.calls).toEqual([
		[JSON.stringify({ ...failure, errorType: 'TypeError' })],
		[JSON.stringify({ ...failure, errorType: 'Error' })],
	]);
});

it.each(['http', 'jobs'])('closes pools once after both HTTP and jobs stop when %s finishes first', async (first) => {
	vi.useFakeTimers();
	const http = Promise.withResolvers<void>();
	const job = Promise.withResolvers<void>();
	const run = vi.fn(() => job.promise);
	const stop = startJobs([{ run, everyMs: 2000, immediate: true, failure: { event: 'work' } }]);
	const closePools = vi.fn(async () => {});
	const stopHttp = vi.fn(() => http.promise);
	await vi.advanceTimersByTimeAsync(0);
	const close = shutdownOnce(stopHttp, stop, closePools);
	const pending = close();
	expect(close()).toBe(pending);
	expect(stopHttp).toHaveBeenCalledOnce();
	if (first === 'http') http.resolve();
	else job.resolve();
	await vi.advanceTimersByTimeAsync(4000);
	expect(run).toHaveBeenCalledOnce();
	expect(closePools).not.toHaveBeenCalled();
	http.resolve();
	job.resolve();
	await pending;
	await close();
	expect(closePools).toHaveBeenCalledOnce();
});
