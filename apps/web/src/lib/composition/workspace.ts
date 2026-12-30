import { demoContractFiles } from './contract-files.ts';
import type { BackendFactory } from '../backend/types.ts';

/**
 * The backend this build talks to. `VITE_API_URL` is fixed when the app is built, so a build for the API never
 * loads the demo (and the build check in `vite.config.ts` keeps it out of the app's own chunks).
 */
export async function loadBackend(): Promise<BackendFactory> {
	const apiUrl = import.meta.env.VITE_API_URL as string | undefined;
	if (apiUrl) {
		const { createRemoteBackend } = await import('../backend/remote.ts');
		return (core) => createRemoteBackend(core, apiUrl);
	}
	const { createDemoBackend } = await import('../demo/backend.ts');
	return (core) => createDemoBackend(core, demoContractFiles());
}
