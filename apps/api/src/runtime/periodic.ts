/** One independent work stream. A slow round never overlaps its successor. */
export interface PeriodicJob {
	everyMs: number;
	immediate?: boolean;
	run: () => Promise<unknown>;
	failure: { event: string; job?: string };
}

function reportFailure(failure: PeriodicJob['failure'], error: unknown) {
	console.error(JSON.stringify({ ...failure, errorType: error instanceof Error ? error.name : 'Error' }));
}

export function startJobs(jobs: readonly PeriodicJob[], report = reportFailure) {
	const running = new Set<Promise<void>>();
	const timers = jobs.map(({ everyMs, immediate, run, failure }) => {
		let busy = false;
		function tick() {
			if (busy) return;
			busy = true;
			const work = Promise.resolve()
				.then(run)
				.then(
					() => undefined,
					(error: unknown) => report(failure, error),
				)
				.finally(() => {
					busy = false;
					running.delete(work);
				});
			running.add(work);
		}
		const timer = setInterval(tick, everyMs);
		timer.unref();
		if (immediate) tick();
		return timer;
	});

	return async function stopJobs() {
		for (const timer of timers) clearInterval(timer);
		await Promise.allSettled(running);
	};
}
