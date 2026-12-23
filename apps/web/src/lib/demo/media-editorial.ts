import { exampleVideo, addExamples } from './media-examples.ts';
import { affectedMockPlans } from './media-plans.ts';
import { mediaPermission, mediaProfiles, type MediaScope } from '@clinks/domain/media';
import { newId } from '@clinks/domain/ids';
import {
	newEditorialDraft,
	identifyEntries,
	regions,
	writeEditorial,
	type EditorialKind,
	type EditorialDetails,
	type EditorialRecord,
} from '@clinks/contracts/media-editorial';
import type { WorkspaceCache, Tables } from '../data/database.ts';
import { type RequestContext } from '../data/repository.ts';
import { allowedCaller, mockError } from './repository.ts';
import type { MediaEditorialRepository } from '../data/media-editorial.ts';

export function demoMediaEditorial(db: WorkspaceCache, ctx: RequestContext): MediaEditorialRepository {
	function library(scope: MediaScope, action: 'edit' | 'publish' | 'read') {
		const { tenantId } = allowedCaller(
			ctx,
			mediaPermission(
				scope,
				action === 'read' ? (ctx.can(mediaPermission(scope, 'edit')) ? 'edit' : 'publish') : action,
			),
		);
		if (!ctx.booked(scope)) throw mockError(ctx, 'forbidden', 'error.forbidden');
		const stored = db.table('mediaEditorial').find((r) => r.tenantId === tenantId && r.scope === scope);
		const settings = db.table('mediaSettings').find((r) => r.tenantId === tenantId && r.scope === scope)?.settings;
		const meta = { categories: settings?.categories ?? [], publicCatalog: settings?.publicCatalog ?? false };
		if (stored) return { ...stored, ...meta };
		const id = newId<string>();
		const sources = [
			{
				id: newId<string>(),
				assetId: newId<string>(),
				scope,
				title: ctx.localize('ui.ws.editorial.example.' + scope),
				language: 'de-CH',
				durationSeconds: 62,
			},
		];
		const initial = {
			id,
			tenantId,
			scope,
			records: [] as EditorialRecord[],
			published: [] as Tables['mediaEditorial']['published'],
			sources,
		};
		db.table('mediaEditorial').push(initial);
		return { ...initial, ...meta };
	}
	function invalid(): never {
		throw mockError(ctx, 'validation', 'error.validation');
	}
	function find(rows: EditorialRecord[], kind: EditorialKind, id: string, revision: number) {
		const rec = rows.find((r) => r.kind === kind && r.id === id);
		if ((rec?.revision ?? 0) !== revision) throw mockError(ctx, 'conflict', 'error.conflict');
		return rec;
	}
	function check(
		lib: ReturnType<typeof library>,
		scope: MediaScope,
		kind: EditorialKind,
		id: string,
		d: EditorialDetails,
		previous?: EditorialDetails,
	) {
		const allowed: readonly string[] = mediaProfiles[scope].fields;
		if (
			[d, ...Object.values(d.translations ?? {})].some((text) =>
				Object.keys(text.fields).some((key) => !allowed.includes(key)),
			) ||
			d.categories.some(
				(cid) => !lib.categories.some((c) => c.id === cid && (!c.archived || previous?.categories.includes(cid))),
			)
		)
			invalid();
		if (
			kind === 'video' &&
			(!lib.sources.some((s) => s.id === d.sourceVersionId && s.assetId === id) || d.entries.length)
		)
			invalid();
		if (kind === 'playlist' && (d.sourceVersionId || d.captions)) invalid();
		const video = (vid: string) =>
			lib.published.find(
				(p) =>
					p.id === vid &&
					p.kind === 'video' &&
					lib.records.some((r) => r.kind === 'video' && r.id === p.ownerId && !r.blocked),
			);
		if (d.entries.some((e) => !video(e.mediaVersionId) && !(scope === 'physio' && e.pendingTitle))) invalid();
		if (d.trailerVersionId) {
			const trailer = video(d.trailerVersionId);
			if (
				!trailer?.draft.freePlayback ||
				!trailer.draft.publicListing ||
				!lib.records.some((r) => r.currentVersionId === trailer.id) ||
				(kind === 'video' && trailer.ownerId === id)
			)
				invalid();
		}
	}
	return {
		examples: () =>
			db.request(() => {
				library('physio', 'publish');
				addExamples(library('physio', 'edit'), ctx);
			}, ['mediaEditorial']),
		preview: (scope, id) => {
			const lib = library(scope, 'read');
			const source = lib.sources.find((s) => s.id === id);
			if (!source || lib.records.some((r) => r.id === source.assetId && r.blocked)) invalid();
			return { url: exampleVideo(id), expires: Infinity, demo: true };
		},
		get: (scope, kind, id) =>
			db.request(() => {
				const row = library(scope, 'read').records.find((r) => r.id === id && r.kind === kind);
				if (!row) invalid();
				return row;
			}),
		list: (scope) =>
			db.request(() => {
				const { sources, records, published, categories, publicCatalog } = library(scope, 'read');
				return {
					sources,
					activeSubscription: db
						.table('mediaOffers')
						.some((o) => o.tenantId === ctx.tenantId() && o.scope === scope && o.versions.at(-1)?.practiceSubscription),
					categories,
					publicCatalog,
					regions: regions(
						records.flatMap(({ draft }) => [
							draft.fields.bodyRegion,
							...draft.entries.map((e) => e.regions),
							...Object.values(draft.translations ?? {}).map((t) => t.fields.bodyRegion),
						]),
					),
					records: records.map(({ draft, ...r }) => ({
						...r,
						cover: draft.cover,
						unpublished:
							JSON.stringify(draft) !== JSON.stringify(published.find((p) => p.id === r.currentVersionId)?.draft),
						count: draft.entries.length,
						publicListing: draft.publicListing,
						freePlayback: draft.freePlayback,
						personalEligible: draft.personalEligible,
						packageEligible: draft.packageEligible,
						title: draft.title,
					})),
					published: published.map(({ draft, ...r }) => ({
						...r,
						draft: {
							cover: draft.cover,
							inSubscription: draft.inSubscription,
							sourceVersionId: draft.sourceVersionId,
							instructions: draft.instructions,
							translations: draft.translations,
							fields: draft.fields,
							title: draft.title,
							language: draft.language,
							freePlayback: draft.freePlayback,
							personalEligible: draft.personalEligible,
							packageEligible: draft.packageEligible,
							publicListing: draft.publicListing,
						},
					})),
				};
			}, ['mediaEditorial']),
		save: (scope, kind, id, revision, draft) =>
			db.request(() => {
				const lib = library(scope, 'edit'),
					rec = find(lib.records, kind, id, revision);
				const parsed = writeEditorial.safeParse({ revision, draft });
				if (!parsed.success || !identifyEntries(parsed.data.draft, () => newId<string>(), rec?.draft)) invalid();
				check(lib, scope, kind, id, parsed.data.draft, rec?.draft);
				if (rec) {
					rec.draft = parsed.data.draft;
					rec.revision++;
					return rec;
				}
				const created = { id, kind, revision: 1, blocked: false, currentVersionId: null, draft: parsed.data.draft };
				// Match the API's newest-first shelf. Keep a newly saved playlist in its draft card's place.
				lib.records.unshift(created);
				return created;
			}, ['mediaEditorial']),
		publish: (scope, kind, id, revision) =>
			db.request(() => {
				const lib = library(scope, 'publish'),
					r = find(lib.records, kind, id, revision);
				if (!r || r.blocked || (kind === 'playlist' && !r.draft.entries.length)) invalid();
				check(lib, scope, kind, id, r.draft, r.draft);
				if (
					r.draft.inSubscription &&
					(scope !== 'physio' ||
						kind !== 'playlist' ||
						!r.draft.packageEligible ||
						r.draft.entries.some(
							(e) => !e.pendingTitle && !lib.published.find((v) => v.id === e.mediaVersionId)?.draft.packageEligible,
						))
				)
					invalid();
				const pending = r.draft.entries.filter((e) => e.pendingTitle);
				if (pending.length) {
					library(scope, 'edit');
					const ready = new Map<string, (typeof lib.sources)[number]>();
					for (const e of pending) {
						const source = lib.sources.find((v) => v.id === e.mediaVersionId);
						if (!source || lib.records.some((row) => row.id === source.assetId)) invalid();
						ready.set(source.id, source);
					}
					for (const source of ready.values()) {
						const video = {
							...newEditorialDraft(source.title, source.id, source.language),
							personalEligible: r.draft.personalEligible,
							packageEligible: r.draft.packageEligible,
						};
						const version = newId<string>();
						lib.records.push({
							id: source.assetId,
							kind: 'video',
							revision: 2,
							currentVersionId: version,
							blocked: false,
							draft: video,
						});
						lib.published.push({ id: version, ownerId: source.assetId, kind: 'video', draft: structuredClone(video) });
						for (const e of pending.filter((e) => e.mediaVersionId === source.id)) {
							e.mediaVersionId = version;
							delete e.pendingTitle;
						}
					}
				}
				const versionId = newId<string>();
				lib.published.push({ id: versionId, kind, ownerId: id, draft: structuredClone(r.draft) });
				r.currentVersionId = versionId;
				r.revision++;
				return r;
			}, ['mediaEditorial']),
		block: (scope, kind, id, revision, blocked) =>
			db.request(() => {
				const r = find(library(scope, 'publish').records, kind, id, revision);
				if (!r) invalid();
				if (r.blocked !== blocked) {
					r.blocked = blocked;
					r.revision++;
				}
				return r;
			}, ['mediaEditorial']),
		affected: (scope, kind, id) =>
			db.request(() => {
				const lib = library(scope, 'publish');
				if (!lib.records.some((r) => r.kind === kind && r.id === id)) invalid();
				const versions = new Set(lib.published.filter((v) => v.kind === kind && v.ownerId === id).map((v) => v.id));
				const targetIds = new Set([
					...versions,
					...lib.published
						.filter((v) => v.kind === 'playlist' && v.draft.entries.some((e) => versions.has(e.mediaVersionId)))
						.map((v) => v.id),
				]);
				const offers = db
					.table('mediaOffers')
					.filter(
						(o) =>
							o.tenantId === lib.tenantId &&
							o.scope === scope &&
							o.versions.at(-1)?.items.some((i) => targetIds.has(i.id)),
					).length;
				return { ...affectedMockPlans(db, ctx, scope, kind, id), offers, paid: 0 };
			}),
	};
}
