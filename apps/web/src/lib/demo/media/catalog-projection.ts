import { catalogProjection, type ListedVideo } from '@clinks/contracts/media-catalog-projection';
import type { CatalogDetail } from '@clinks/contracts/media-catalog';
import { publicOffer } from '@clinks/contracts/media-offers';
import { moduleBooked } from '@clinks/domain/permissions';
import type { TableReader } from '../../data/database.ts';
import type { MockMediaEditorial, MockMediaSettings } from '../../data/snapshot/media.ts';
import type { DemoRecords } from '../record-store.ts';
import { exampleClip } from './examples.ts';
import { identity, replaceCatalog, type Snapshot } from './catalog-store.ts';
import { publicationIndex } from './publication-index.ts';

function projectEntries(
	library: MockMediaEditorial | undefined,
	index: ReturnType<typeof publicationIndex>,
	categories: Set<string>,
) {
	const published = index.current.filter((p) => p.draft.publicListing);
	const videos = new Map(published.filter((p) => p.kind === 'video').map((p) => [p.id, p.draft]));
	const durations = new Map(library?.sources.map((s) => [s.id, s.durationSeconds]));
	const lengths = new Map(
		library?.published
			.filter((p) => p.kind === 'video')
			.map((p) => [p.id, durations.get(p.draft.sourceVersionId ?? '') ?? 0]),
	);
	function lookup(id: string): ListedVideo | null {
		const draft = videos.get(id);
		if (!draft?.freePlayback) return null;
		const { title, language, instructions, translations, cover } = draft;
		return { id, title, language, instructions, translations, cover, free: true };
	}
	function playable(clip: CatalogDetail['clips'][number]) {
		return { ...clip, ...exampleClip(videos.get(clip.versionId)?.sourceVersionId ?? null) };
	}
	return published
		.map(({ id, kind, draft }) => {
			const { title, language, cover, translations, instructions, freePlayback: free } = draft;
			const durationSeconds =
				kind === 'video'
					? (lengths.get(id) ?? 0)
					: draft.entries.reduce(
							(sum, e) => sum + (lengths.get(e.mediaVersionId) ?? 0) * e.repetitions + e.pauseSeconds,
							0,
						);
			const entries =
				free && kind === 'playlist'
					? draft.entries.map((entry) => {
							const video = lookup(entry.mediaVersionId);
							return video
								? { ...video, entry, repetitions: entry.repetitions, pauseSeconds: entry.pauseSeconds }
								: null;
						})
					: [];
			const detail = catalogProjection(
				{ id, kind, title, language, cover, translations, free, instructions, poster: false, durationSeconds },
				entries,
				draft.trailerVersionId ? lookup(draft.trailerVersionId) : null,
			);
			return {
				...detail,
				clips: detail.clips.map(playable),
				trailer: detail.trailer ? playable(detail.trailer) : null,
				categories: draft.categories.filter((c) => categories.has(c)),
			};
		})
		.sort((a, b) => a.title.localeCompare(b.title) || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id));
}

function projection(db: TableReader, { tenantId, scope, settings }: MockMediaSettings, practice: string) {
	const library = db.table('mediaEditorial').find((r) => r.tenantId === tenantId && r.scope === scope);
	const index = publicationIndex(library);
	const categories = settings.categories.filter((c) => c.filterable && !c.archived);
	const entries = projectEntries(library, index, new Set(categories.map((c) => c.id)));
	const listed = new Set(entries.flatMap((e) => e.categories));
	const offers = settings.sales
		? db
				.table('mediaOffers')
				.filter((r) => r.tenantId === tenantId && r.scope === scope)
				.map((r) => r.versions.at(-1))
				.filter((o) => o && !o.paused && o.items.every(index.sellable))
				.map((o) => publicOffer.parse(o))
		: [];
	return {
		offers,
		name: settings.displayName,
		practice,
		sales: settings.sales,
		bookingUrl: null,
		categories: categories.filter((c) => listed.has(c.id)).map(({ id, name }) => ({ id, name })),
		languages: [...new Set(entries.map((e) => e.language))].sort(),
		entries,
	};
}

export function projectDemoCatalog(db: TableReader, records: Pick<DemoRecords, 'commit'>) {
	const snapshot: Snapshot = {};
	const tenants = new Map(db.table('tenants').map((t) => [t.id, t]));
	for (const row of db.table('mediaSettings')) {
		const tenant = tenants.get(row.tenantId);
		if (tenant && moduleBooked(tenant, row.scope) && row.settings.publicCatalog)
			snapshot[identity(tenant.id, row.scope)] = projection(db, row, tenant.name);
	}
	replaceCatalog(records, snapshot);
}
