import type { OfflineFiles } from '../../src/lib/platform/types.ts';

export function memoryFiles() {
	const blobs = new Map<string, Blob>();
	const storage: OfflineFiles = {
		get: async (key) => blobs.get(key) ?? null,
		put: async (key, blob) => {
			blobs.set(key, blob);
		},
		remove: async (key) => {
			blobs.delete(key);
		},
		keys: async () => [...blobs.keys()],
		clear: async () => {
			blobs.clear();
		},
	};
	return { blobs, storage };
}
