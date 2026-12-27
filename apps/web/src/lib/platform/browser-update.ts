import type { ReadyUpdate } from './types.ts';

function withDeadline<T>(ms: number, run: (signal: AbortSignal) => Promise<T>) {
	const signal = AbortSignal.timeout(ms);
	const expired = new Promise<never>((_, reject) => {
		signal.addEventListener('abort', () => reject(signal.reason), { once: true });
	});
	return Promise.race([run(signal), expired]);
}

function waitForWorker(worker: ServiceWorker, signal: AbortSignal, target: 'installed' | 'activated') {
	return new Promise<void>((resolve, reject) => {
		function check() {
			if (worker.state === 'redundant') reject(new Error('Update superseded'));
			else if (worker.state === target || worker.state === 'activated') resolve();
			else return;
			worker.removeEventListener('statechange', check);
		}
		worker.addEventListener('statechange', check, { signal });
		check();
	});
}

function install(phase: 'prepare' | 'confirm') {
	return withDeadline(60_000, async (signal) => {
		const registration = await navigator.serviceWorker.getRegistration();
		signal.throwIfAborted();
		if (!registration) return;
		// SvelteKit can discover a new version before the browser starts downloading its offline files.
		// A second release may also have arrived while the notice was open.
		if (phase === 'confirm' || (!registration.installing && !registration.waiting)) await registration.update();
		signal.throwIfAborted();
		const worker = registration.installing ?? registration.waiting ?? registration.active;
		if (worker) await waitForWorker(worker, signal, 'installed');
		return worker;
	});
}

async function activate(prepared: ServiceWorker | null | undefined) {
	const worker = prepared && navigator.onLine ? await install('confirm') : prepared;
	if (worker && worker.state !== 'activated') {
		await withDeadline(10_000, (signal) => {
			if (worker.state === 'installed') worker.postMessage({ type: 'SKIP_WAITING' });
			return waitForWorker(worker, signal, 'activated');
		});
	}
	location.reload();
}

/** Prepare in the background. Only the tab where someone chooses to reload activates the update. */
export async function prepareBrowserUpdate(): Promise<ReadyUpdate> {
	const worker = typeof navigator !== 'undefined' && navigator.serviceWorker ? await install('prepare') : undefined;
	let applying: Promise<void> | undefined;
	// A draft guard can cancel location.reload(). Only coalesce clicks during the same attempt.
	return () => {
		applying ??= activate(worker).finally(() => {
			applying = undefined;
		});
		return applying;
	};
}
