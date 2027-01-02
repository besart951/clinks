import { browserQrImages } from './qr-images.ts';
import { browserFileCache } from './file-cache.ts';
import { prepareBrowserUpdate } from './browser-update.ts';
import { saveWebFile } from './save-file.ts';
import { version } from '$app/env';
import { updated } from '$app/state';
import type { SharedInbox, FileStore, GeoPoint, LocationProvider, Notifier, Platform, Updater } from './types.ts';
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

/** SvelteKit polls for the deployed version. The browser installs its offline copy before offering a reload. */
const browserUpdater: Updater = {
	version,
	get available() {
		return updated.current;
	},
	prepare: prepareBrowserUpdate,
};

/** The service worker puts shared files here (service-worker/index.ts, `share-target`). */
const sharedCache = 'clinks-shared-files';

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

const browserLocation: LocationProvider = {
	current() {
		if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(null);
		return new Promise<GeoPoint | null>((resolve) => {
			navigator.geolocation.getCurrentPosition(
				(position) => {
					const { latitude, longitude, accuracy } = position.coords;
					if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
						resolve(null);
						return;
					}
					const roundedAccuracy = Number.isFinite(accuracy)
						? Math.min(100_000, Math.max(0, Math.round(accuracy)))
						: null;
					resolve({
						lat: Number(latitude.toFixed(6)),
						lng: Number(longitude.toFixed(6)),
						accuracyM: roundedAccuracy,
					});
				},
				() => resolve(null),
				{ enableHighAccuracy: true, timeout: 6000, maximumAge: 30_000 },
			);
		});
	},
};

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
		qr: browserQrImages,
		notifier: browserNotifier,
		location: browserLocation,
		updater: browserUpdater,
		inbox: browserInbox,
		offline: browserFileCache('clinks-offline-files'),
	};
}
