import type { MediaScope } from '@clinks/domain/media';
import type { EditorialKind } from '@clinks/contracts/media-editorial';
import {
	catalogDetail,
	catalogPage,
	catalogPath,
	type CatalogDetail,
	type CatalogPage,
	type CatalogQuery,
} from '@clinks/contracts/media-catalog';
import { StoragePreferences, browserStorage } from '../platform/web-storage.ts';
export type CatalogRepo = {
	list: (q: CatalogQuery, signal?: AbortSignal) => Promise<CatalogPage>;
	detail: (k: EditorialKind, id: string) => Promise<CatalogDetail>;
};
export async function publicMediaRepository(tenantId: string, scope: MediaScope): Promise<CatalogRepo> {
	// Checked on the build constant itself, so a build for the API drops the demo branch.
	if (!import.meta.env.VITE_API_URL)
		return (await import('../demo/media-catalog.ts')).demoCatalog(
			new StoragePreferences(browserStorage()),
			tenantId,
			scope,
		);
	const origin = import.meta.env.VITE_API_URL.replace(/\/$/u, '');
	const base = origin + catalogPath(tenantId, scope);
	async function fetchPublic(path: string, signal?: AbortSignal) {
		const reply = await fetch(path, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal });
		if (!reply.ok) throw Error('unavailable');
		return reply.json();
	}
	return {
		async list(q, signal) {
			const search = new URLSearchParams({ page: String(q.page) });
			if (q.q) search.set('q', q.q);
			if (q.category) search.set('category', q.category);
			if (q.language) search.set('language', q.language);
			return catalogPage.parse(await fetchPublic(base + '?' + search, signal));
		},
		async detail(kind, id) {
			return catalogDetail.parse(await fetchPublic(base + '/' + kind + '/' + encodeURIComponent(id)));
		},
	};
}
export function catalogPoster(tenantId: string, scope: MediaScope, id: string) {
	return (
		import.meta.env.VITE_API_URL?.replace(/\/$/u, '') +
		catalogPath(tenantId, scope) +
		'/video/' +
		encodeURIComponent(id) +
		'/poster'
	);
}
