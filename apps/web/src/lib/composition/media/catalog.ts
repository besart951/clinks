import type { MediaScope } from '@clinks/domain/media';
import { StoragePreferences, browserStorage } from '../../platform/web-storage.ts';
import { remoteMediaCatalog, remotePoster, type CatalogRepo } from '../../data/media/catalog.ts';
export async function publicMediaRepository(tenantId: string, scope: MediaScope): Promise<CatalogRepo> {
	// Checked on the build constant itself, so a build for the API drops the demo branch.
	if (!import.meta.env.VITE_API_URL)
		return (await import('../../demo/media/catalog.ts')).demoCatalog(
			new StoragePreferences(browserStorage()),
			tenantId,
			scope,
		);
	const origin = import.meta.env.VITE_API_URL.replace(/\/$/u, '');

	return remoteMediaCatalog(origin, tenantId, scope);
}
export function catalogPoster(tenantId: string, scope: MediaScope, id: string) {
	const origin = import.meta.env.VITE_API_URL?.replace(/\/$/u, '');
	return origin ? remotePoster(origin, tenantId, scope, id) : undefined;
}
