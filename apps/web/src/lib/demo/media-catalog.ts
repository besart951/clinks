import { entryText, viewerText } from '@clinks/contracts/media-editorial';
import { exampleClip } from './media-examples.ts';
import { publicOffer, type PublicOffer } from '@clinks/contracts/media-offers';
import { moduleBooked } from '@clinks/domain/permissions';
import type { MediaScope } from '@clinks/domain/media';
import {
	catalogItem,
	pageSize,
	type CatalogDetail,
	type CatalogPage,
	type CatalogQuery,
} from '@clinks/contracts/media-catalog';
import type { WorkspaceCache } from '../data/database.ts';
import type { Preferences } from '../platform/types.ts';
const key = 'clinks.demo.public-media.v1';
type PublicEntry = CatalogDetail & { categories: string[] };
type Snapshot = Record<
	string,
	Omit<CatalogPage, 'items' | 'nextPage'> & { entries: PublicEntry[]; offers: PublicOffer[] }
>;
const identity = (tenantId: string, scope: MediaScope) => tenantId + '/' + scope;
/** Guests only read this deliberately narrow projection. Drafts, staff records and access grants stay in the workspace. */
export function projectDemoCatalog(db: WorkspaceCache, prefs: Preferences) {
	const view: Snapshot = {};
	for (const row of db.table('mediaSettings')) {
		const { tenantId, scope, settings } = row,
			tenant = db.table('tenants').find((t) => t.id === tenantId);
		if (!tenant || !moduleBooked(tenant, scope) || !settings.publicCatalog) continue;
		const lib = db.table('mediaEditorial').find((r) => r.tenantId === tenantId && r.scope === scope);
		const published =
			lib?.published.filter(
				(p) =>
					p.draft.publicListing &&
					lib.records.some((r) => r.kind === p.kind && r.id === p.ownerId && !r.blocked && r.currentVersionId === p.id),
			) ?? [];
		const sourceDuration = (vid: string) => {
			const video = lib?.published.find((p) => p.id === vid && p.kind === 'video');
			return lib?.sources.find((s) => s.id === video?.draft.sourceVersionId)?.durationSeconds ?? 0;
		};
		const getClip = (id: string) => {
			const p = published.find((p) => p.kind === 'video' && p.id === id && p.draft.freePlayback);
			return p
				? {
						...exampleClip(p.draft.sourceVersionId),
						versionId: id,
						cover: p.draft.cover,
						title: p.draft.title,
						translations: viewerText(p.draft.translations, true),
						instructions: p.draft.instructions,
						repetitions: 1,
						pauseSeconds: 0,
					}
				: null;
		};
		const entries: PublicEntry[] = published
			.map(({ id, kind, draft: d }) => {
				const clips: CatalogDetail['clips'] = [];
				let restrictedEntries = 0;
				if (d.freePlayback && kind === 'video') {
					const clip = getClip(id);
					if (clip) clips.push(clip);
				}
				if (d.freePlayback && kind === 'playlist')
					for (const e of d.entries) {
						const clip = getClip(e.mediaVersionId);
						if (clip)
							clips.push({
								...clip,
								...entryText(
									{ ...clip, language: lib?.published.find((p) => p.id === e.mediaVersionId)?.draft.language ?? 'de' },
									e,
								),
								pauseSeconds: e.pauseSeconds,
								repetitions: e.repetitions,
							});
						else restrictedEntries++;
					}
				return {
					id,
					kind,
					cover: d.cover,
					title: d.title,
					translations: viewerText(d.translations, d.freePlayback),
					language: d.language,
					free: d.freePlayback,
					poster: false,
					durationSeconds:
						kind === 'video'
							? sourceDuration(id)
							: d.entries.reduce(
									(sum, e) => sum + sourceDuration(e.mediaVersionId) * e.repetitions + e.pauseSeconds,
									0,
								),
					instructions: d.freePlayback ? d.instructions : '',
					clips,
					trailer: d.trailerVersionId ? getClip(d.trailerVersionId) : null,
					restrictedEntries,
					categories: d.categories.filter((id) =>
						settings.categories.some((c) => c.id === id && c.filterable && !c.archived),
					),
				};
			})
			.sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
		const eligible = (id: string) =>
			lib?.published.find(
				(p) =>
					p.id === id &&
					p.draft.packageEligible &&
					lib.records.some((r) => r.id === p.ownerId && r.kind === p.kind && !r.blocked),
			);
		const offers = settings.sales
			? db
					.table('mediaOffers')
					.filter((r) => r.tenantId === tenantId && r.scope === scope)
					.map((r) => r.versions.at(-1))
					.filter(
						(o) =>
							o &&
							!o.paused &&
							o.items.every((i) => {
								const p = eligible(i.id);
								return p && p.draft.entries.every((e) => eligible(e.mediaVersionId));
							}),
					)
					.map((o) => publicOffer.parse(o))
			: [];
		view[identity(tenantId, scope)] = {
			offers,
			name: settings.displayName,
			practice: tenant.name,
			sales: settings.sales,
			bookingUrl: null,
			categories: settings.categories
				.filter((c) => entries.some((e) => e.categories.includes(c.id)))
				.map(({ id, name }) => ({ id, name })),
			languages: [...new Set(entries.map((e) => e.language))].sort(),
			entries,
		};
	}
	prefs.write(key, view);
}
export function publicDemoView(prefs: Preferences, tenantId: string, scope: MediaScope) {
	return prefs.read<Snapshot>(key, {})[identity(tenantId, scope)];
}
export function demoCatalog(prefs: Preferences, tenantId: string, scope: MediaScope) {
	function view() {
		const v = publicDemoView(prefs, tenantId, scope);
		if (!v) throw Error('unavailable');
		return v;
	}
	return {
		async list(query: CatalogQuery): Promise<CatalogPage> {
			const { entries, offers: _offers, ...header } = view(),
				rows = entries.filter(
					(r) =>
						(!query.language || r.language === query.language) &&
						(!query.category || r.categories.includes(query.category)) &&
						[r.title, ...Object.values(r.translations ?? {}).map((t) => t.title)].some((title) =>
							title.toLocaleLowerCase().includes(query.q.toLocaleLowerCase()),
						),
				);
			const start = (query.page - 1) * pageSize;
			return {
				...header,
				items: rows
					.slice(start, start + pageSize)
					.map((r) => catalogItem.parse({ ...r, translations: viewerText(r.translations) })),
				nextPage: rows.length > start + pageSize ? query.page + 1 : null,
			};
		},
		async detail(kind: 'video' | 'playlist', id: string) {
			const v = view().entries.find((r) => r.kind === kind && r.id === id);
			if (!v) throw Error('unavailable');
			return v;
		},
	};
}
