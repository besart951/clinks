import { afterEach, expect, it, vi } from 'vitest';
import { NetworkSimulator } from '../src/lib/data/network.svelte.ts';
import { StoragePreferences } from '../src/lib/platform/web-storage.ts';

afterEach(() => {
	vi.unstubAllGlobals();
});

function offlineBrowser() {
	vi.stubGlobal('navigator', { onLine: false });
	vi.stubGlobal('window', new EventTarget());
}

it('keeps a self-contained demo usable offline and respects the explicit offline switch', () => {
	offlineBrowser();
	const network = new NetworkSimulator(new StoragePreferences(null), 'local');
	const stop = network.watchBrowser();
	expect(network.conditions().offline).toBe(false);
	window.dispatchEvent(new Event('offline'));
	expect(network.offline).toBe(false);
	network.update({ simulateOffline: true });
	window.dispatchEvent(new Event('online'));
	expect(network.conditions().offline).toBe(true);
	network.update({ simulateOffline: false });
	expect(network.offline).toBe(false);
	stop();
});

it('follows initial connectivity and later changes in the web app until cleanup', () => {
	offlineBrowser();
	const network = new NetworkSimulator(new StoragePreferences(null), 'browser');
	const stop = network.watchBrowser();
	expect(network.conditions().offline).toBe(true);
	window.dispatchEvent(new Event('online'));
	expect(network.offline).toBe(false);
	window.dispatchEvent(new Event('offline'));
	expect(network.offline).toBe(true);
	stop();
	window.dispatchEvent(new Event('online'));
	expect(network.offline).toBe(true);
});
