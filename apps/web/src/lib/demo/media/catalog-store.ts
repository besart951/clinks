import type { PublicOffer } from '@clinks/contracts/media-offers';
import type { CatalogDetail, CatalogPage } from '@clinks/contracts/media-catalog';
import type { MediaScope } from '@clinks/domain/media';
import type { Preferences } from '../../platform/types.ts';
import type { DemoRecords } from '../record-store.ts';

const key = 'clinks.demo.public-media.v1';
type PublicEntry = CatalogDetail & { categories: string[] };
export type Snapshot = Record<
	string,
	Omit<CatalogPage, 'items' | 'nextPage'> & { entries: PublicEntry[]; offers: PublicOffer[] }
>;
export const identity = (tenantId: string, scope: MediaScope) => tenantId + '/' + scope;

export function replaceCatalog(records: Pick<DemoRecords, 'commit'>, snapshot: Snapshot) {
	try {
		records.commit([key, snapshot]);
	} catch {
		// A stale public copy could expose withdrawn exercises. Remove it even when the new copy exceeds quota.
		try {
			records.commit([key, null]);
		} catch {
			/* Browser storage is unavailable for this session. */
		}
	}
}
export function publicDemoView(prefs: Pick<Preferences, 'read'>, tenantId: string, scope: MediaScope) {
	return prefs.read<Snapshot>(key, {})[identity(tenantId, scope)];
}
