import type { OfflineFiles } from './types.ts';

const offlineKey = (key: string) => `/offline/${encodeURIComponent(key)}`;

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
