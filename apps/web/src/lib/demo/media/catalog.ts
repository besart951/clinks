import { catalogSummary } from '@clinks/contracts/media-catalog-projection';
import { pageSize, type CatalogPage, type CatalogQuery } from '@clinks/contracts/media-catalog';
import type { MediaScope } from '@clinks/domain/media';
import type { Preferences } from '../../platform/types.ts';
import { publicDemoView } from './catalog-store.ts';
import type { CatalogRepo } from '../../data/media/catalog.ts';

export function demoCatalog(prefs: Pick<Preferences, 'read'>, tenantId: string, scope: MediaScope): CatalogRepo {
	function view() {
		const v = publicDemoView(prefs, tenantId, scope);
		if (!v) throw Error('unavailable');
		return v;
	}
	return {
		async list(query: CatalogQuery): Promise<CatalogPage> {
			const search = query.q.toLocaleLowerCase();
			const { entries, offers: _offers, ...header } = view(),
				rows = entries.filter(
					(r) =>
						(!query.language || r.language === query.language) &&
						(!query.category || r.categories.includes(query.category)) &&
						[r.title, ...Object.values(r.translations ?? {}).map((t) => t.title)].some((title) =>
							title.toLocaleLowerCase().includes(search),
						),
				);
			const start = (query.page - 1) * pageSize;
			return {
				...header,
				items: rows.slice(start, start + pageSize).map(catalogSummary),
				nextPage: rows.length > start + pageSize ? query.page + 1 : null,
			};
		},
		async detail(kind: 'video' | 'playlist', id: string) {
			const v = view().entries.find((r) => r.kind === kind && r.id === id);
			if (!v) throw Error('unavailable');
			const { categories: _categories, ...detail } = v;
			return detail;
		},
	};
}

export function demoPublicOffers(prefs: Pick<Preferences, 'read'>, tenantId: string, scope: MediaScope, now: number) {
	const view = publicDemoView(prefs, tenantId, scope);
	if (!view?.sales) return [];
	return view.offers.filter(
		(o) => (!o.startsAt || Date.parse(o.startsAt) <= now) && (!o.endsAt || Date.parse(o.endsAt) > now),
	);
}
