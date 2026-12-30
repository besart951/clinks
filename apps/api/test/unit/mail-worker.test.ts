import { afterEach, expect, it, vi } from 'vitest';
import { MailWorker, type DeliveryJob } from '../../src/services/delivery/worker.ts';

const first = { tenantId: 'a', outboxId: 'first' };
const second = { tenantId: 'b', outboxId: 'second' };
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

it('shares a pending claim and can restart after a queue error', async () => {
	const pending = Promise.withResolvers<DeliveryJob[]>();
	const claim = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValueOnce([first]).mockResolvedValue([]);
	const deliver = vi.fn().mockResolvedValue(undefined);
	const worker = new MailWorker({ claim, deliver }, { batch: 3 });
	const one = worker.runOnce();
	expect(worker.runOnce()).toBe(one);
	pending.reject(new Error('unavailable'));
	await expect(one).rejects.toThrow('unavailable');
	await worker.drain();
	expect(claim).toHaveBeenCalledTimes(3);
	expect(claim).toHaveBeenCalledWith(3);
	expect(deliver).toHaveBeenCalledExactlyOnceWith(first);
});

it('paces deliveries across batches and tenants, continuing after a rejected job', async () => {
	vi.useFakeTimers();
	const log = vi.spyOn(console, 'error').mockImplementation(() => {});
	const jobs = [first, second];
	const deliver = vi.fn().mockRejectedValueOnce(new Error('private details')).mockResolvedValue(undefined);
	const worker = new MailWorker(
		{ claim: async (size) => jobs.splice(0, size), deliver },
		{ batch: 1, ratePerSecond: 2 },
	);
	const drained = worker.drain();
	await vi.advanceTimersByTimeAsync(499);
	expect(deliver).toHaveBeenCalledExactlyOnceWith(first);
	await vi.advanceTimersByTimeAsync(1);
	await drained;
	expect(deliver).toHaveBeenLastCalledWith(second);
	expect(log).toHaveBeenCalledExactlyOnceWith(JSON.stringify({ event: 'mail.worker_failed', errorType: 'Error' }));
});
