import { saveWebFile } from './save-file.ts';
import { version } from '$app/env';
import { updated } from '$app/state';
import type { OfflineFiles, SharedInbox, FileStore, Notifier, Platform, Updater } from './types.ts';
import { StoragePreferences, StorageSecrets, browserStorage, removePreferencePrefixes } from './web-storage.ts';

const browserFiles: FileStore = {
	readAsDataUrl(file) {
		return new Promise((resolve, reject) => {
			const reader = new FileReader();
			reader.onload = () => resolve(String(reader.result));
			reader.onerror = () => reject(reader.error);
			reader.readAsDataURL(file);
		});
	},
	save: saveWebFile,
	open(url, target) {
		// A mail link hands over to the mail program; a new tab would stay empty.
		if (target === 'current-tab' || url.startsWith('mailto:')) window.location.assign(url);
		else window.open(url, '_blank', 'noopener');
	},
	print() {
		window.print();
	},
	copyText(text) {
		return navigator.clipboard.writeText(text);
	},
};

const browserNotifier: Notifier = {
	notify(title, body) {
		// In the foreground the in-app bell is enough; never ask for permission unprompted.
		if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || !document.hidden) return false;
		new Notification(title, { body });
		return true;
	},
	permission() {
		return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
	},
	async request() {
		if (typeof Notification === 'undefined') return false;
		return (await Notification.requestPermission()) === 'granted';
	},
};

/** SvelteKit polls the deployed version (`version.pollInterval`); activate any waiting SW before reloading. */
const browserUpdater: Updater = {
	version,
	get available() {
		return updated.current;
	},
	apply() {
		let reloaded = false;
		const reload = () => {
			if (reloaded) return;
			reloaded = true;
			location.reload();
		};
		if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
			reload();
			return;
		}
		void navigator.serviceWorker
			.getRegistration()
			.then((registration) => {
				if (!registration?.waiting) {
					reload();
					return;
				}
				navigator.serviceWorker.addEventListener('controllerchange', reload, { once: true });
				setTimeout(reload, 1500);
				registration.waiting.postMessage({ type: 'SKIP_WAITING' });
			})
			.catch(reload);
	},
};

/** The service worker puts shared files here (service-worker/index.ts, `share-target`). */
const sharedCache = 'clinks-shared-files';

const offlineKey = (key: string) => `/offline/${encodeURIComponent(key)}`;

const browserInbox: SharedInbox = {
	async take(fallbackFilename) {
		if (typeof caches === 'undefined') return [];
		const cache = await caches.open(sharedCache);
		const files: File[] = [];
		for (const request of await cache.keys()) {
			const response = await cache.match(request);
			if (response) {
				const name = decodeURIComponent(response.headers.get('x-file-name') ?? fallbackFilename);
				files.push(new File([await response.blob()], name, { type: response.headers.get('content-type') ?? '' }));
			}
			await cache.delete(request);
		}
		return files;
	},
	async clear() {
		if (typeof caches === 'undefined') return;
		await caches.delete(sharedCache);
	},
};

export function browserFileCache(offlineCache: string): OfflineFiles {
	return {
		async get(key) {
			if (typeof caches === 'undefined') return null;
			const response = await (await caches.open(offlineCache)).match(offlineKey(key));
			return response ? response.blob() : null;
		},
		async put(key, content) {
			if (typeof caches === 'undefined') return;
			await (await caches.open(offlineCache)).put(offlineKey(key), new Response(content));
		},
		async keys() {
			if (typeof caches === 'undefined') return [];
			const requests = await (await caches.open(offlineCache)).keys();
			return requests.map((request) => decodeURIComponent(new URL(request.url).pathname.replace('/offline/', '')));
		},
		async remove(key) {
			if (typeof caches === 'undefined') return;
			await (await caches.open(offlineCache)).delete(offlineKey(key));
		},
		async clear() {
			if (typeof caches === 'undefined') return;
			await caches.delete(offlineCache);
		},
	};
}
export function createWebPlatform(): Platform {
	const storage = browserStorage();
	return {
		preferences: new StoragePreferences(storage),
		clearAccountPreferences: () =>
			removePreferencePrefixes(storage, [
				'planner.taskWindow.',
				'clinks.checkout.',
				'clinks.workspace.setup_dismissed.',
			]),
		secure: new StorageSecrets(storage),
		files: browserFiles,
		notifier: browserNotifier,
		updater: browserUpdater,
		inbox: browserInbox,
		offline: browserFileCache('clinks-offline-files'),
	};
}
