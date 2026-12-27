import { afterEach, expect, it, vi } from 'vitest';
import { prepareBrowserUpdate } from '../src/lib/platform/browser-update.ts';

class Worker extends EventTarget {
	constructor(public state: ServiceWorkerState) {
		super();
	}
	postMessage = vi.fn();
	change(state: ServiceWorkerState) {
		this.state = state;
		this.dispatchEvent(new Event('statechange'));
	}
}

function browser() {
	const reload = vi.fn();
	const registration = {
		installing: null as Worker | null,
		waiting: null as Worker | null,
		update: vi.fn(async () => {}),
	};
	const workers = { getRegistration: vi.fn(async () => registration) };
	vi.stubGlobal('location', { reload });
	vi.stubGlobal('navigator', { serviceWorker: workers, onLine: true });
	return { reload, registration, workers };
}

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

it.each(['new', 'installing', 'waiting'] as const)(
	'prepares a %s worker and reloads once after activation',
	async (stage) => {
		const { registration, reload } = browser();
		const worker = new Worker(stage === 'waiting' ? 'installed' : 'installing');
		if (stage === 'new')
			registration.update.mockImplementation(async () => {
				registration.installing = worker;
			});
		else registration[stage] = worker;

		const ready = vi.fn();
		const preparing = prepareBrowserUpdate().then((apply) => {
			ready();
			return apply;
		});
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(registration.update).toHaveBeenCalledTimes(stage === 'new' ? 1 : 0);
		if (stage !== 'waiting') {
			expect(ready).not.toHaveBeenCalled();
			registration.installing = null;
			registration.waiting = worker;
			worker.change('installed');
		}
		const apply = await preparing;
		expect(worker.postMessage).not.toHaveBeenCalled();
		expect(reload).not.toHaveBeenCalled();
		const first = apply();
		const second = apply();
		await vi.waitFor(() => expect(worker.postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'SKIP_WAITING' }));
		worker.change('activating');
		expect(reload).not.toHaveBeenCalled();
		worker.change('activated');
		await Promise.all([first, second]);
		expect(reload).toHaveBeenCalledTimes(1);
	},
);

it('allows the person to reload after another tab activated the worker without forcing this tab to reload', async () => {
	const { registration, reload } = browser();
	const worker = new Worker('installed');
	registration.waiting = worker;
	const apply = await prepareBrowserUpdate();
	worker.change('activated');
	expect(reload).not.toHaveBeenCalled();
	await apply();
	expect(worker.postMessage).not.toHaveBeenCalled();
	expect(reload).toHaveBeenCalledTimes(1);
});

it('keeps a failed installation visible for retry and leaves the current document alone', async () => {
	const { registration, reload } = browser();
	registration.update.mockRejectedValueOnce(new Error('offline'));
	await expect(prepareBrowserUpdate()).rejects.toThrow('offline');
	registration.installing = new Worker('redundant');
	await expect(prepareBrowserUpdate()).rejects.toThrow();
	expect(reload).not.toHaveBeenCalled();
});

it.each(['lookup', 'install', 'activate'])('never reloads late after a stalled %s', async (stage) => {
	const { workers, registration, reload } = browser();
	const deadline = new AbortController();
	vi.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal);
	const worker = new Worker(stage === 'activate' ? 'installed' : 'installing');
	if (stage === 'lookup') workers.getRegistration.mockReturnValue(new Promise(() => {}));
	if (stage === 'install') registration.installing = worker;
	if (stage === 'activate') registration.waiting = worker;
	const work = stage === 'activate' ? (await prepareBrowserUpdate())() : prepareBrowserUpdate();
	await new Promise((resolve) => setTimeout(resolve, 0));
	deadline.abort();
	await expect(work).rejects.toThrow();
	worker.change('activated');
	expect(reload).not.toHaveBeenCalled();
});

it.each(['unsupported', 'unregistered', 'unchanged'])(
	'keeps a normal manual reload available when %s',
	async (mode) => {
		const { workers, reload } = browser();
		if (mode === 'unsupported') vi.stubGlobal('navigator', {});
		if (mode === 'unregistered')
			vi.stubGlobal('navigator', { serviceWorker: { getRegistration: async () => undefined } });
		const apply = await prepareBrowserUpdate();
		expect(reload).not.toHaveBeenCalled();
		if (mode === 'unchanged') expect(workers.getRegistration).toHaveBeenCalledTimes(1);
		await apply();
		expect(reload).toHaveBeenCalledTimes(1);
	},
);

it('accepts another explicit attempt if the browser cancelled a reload to protect an unsaved draft', async () => {
	const { registration, reload } = browser();
	const worker = new Worker('installed');
	registration.waiting = worker;
	const apply = await prepareBrowserUpdate();
	const first = apply();
	await vi.waitFor(() => expect(worker.postMessage).toHaveBeenCalledOnce());
	worker.change('activated');
	await first;
	await apply();
	expect(reload).toHaveBeenCalledTimes(2);
	expect(worker.postMessage).toHaveBeenCalledTimes(1);
});

it('never activates an intermediate version if a second release arrived before confirmation', async () => {
	const { registration, reload } = browser();
	const older = new Worker('installed');
	const latest = new Worker('installing');
	registration.waiting = older;
	const apply = await prepareBrowserUpdate();
	registration.update.mockImplementationOnce(async () => {
		registration.installing = latest;
	});
	const pending = apply();
	await vi.waitFor(() => expect(registration.installing).toBe(latest));
	expect(older.postMessage).not.toHaveBeenCalled();
	expect(latest.postMessage).not.toHaveBeenCalled();
	latest.change('installed');
	await vi.waitFor(() => expect(latest.postMessage).toHaveBeenCalledOnce());
	expect(reload).not.toHaveBeenCalled();
	latest.change('activated');
	await pending;
	expect(reload).toHaveBeenCalledOnce();
});

it('can use the downloaded version when the connection drops before confirmation', async () => {
	const { registration, workers, reload } = browser();
	const worker = new Worker('installed');
	registration.waiting = worker;
	const apply = await prepareBrowserUpdate();
	vi.stubGlobal('navigator', { serviceWorker: workers, onLine: false });
	const pending = apply();
	await vi.waitFor(() => expect(worker.postMessage).toHaveBeenCalledOnce());
	worker.change('activated');
	await pending;
	expect(registration.update).not.toHaveBeenCalled();
	expect(reload).toHaveBeenCalledOnce();
});
