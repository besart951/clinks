import type { BackendFactory } from './types.ts';

/**
 * The backend this build talks to. `VITE_API_URL` is fixed when the app is built, so a build for the API never
 * loads the demo (and the build check in `vite.config.ts` keeps it out of the app's own chunks).
 */
export async function loadBackend(): Promise<BackendFactory> {
	const apiUrl = import.meta.env.VITE_API_URL as string | undefined;
	if (apiUrl) {
		const { createRemoteBackend } = await import('./remote.ts');
		return (core) => createRemoteBackend(core, apiUrl);
	}
	return (await import('../demo/backend.ts')).createDemoBackend;
}
