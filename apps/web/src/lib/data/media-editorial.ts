import { affectedMockPlans } from './mock-media-plans.ts';
import { mediaPermission, mediaProfiles, type MediaScope } from '@clinks/domain/media';
import { newId } from '@clinks/domain/ids';
import {
	writeEditorial,
	type EditorialKind,
	type EditorialDetails,
	type EditorialRecord,
	type EditorialIndex,
} from '@clinks/contracts/media-editorial';
import type { ApiClient } from './api-client.ts';
import type { WorkspaceCache, Tables } from './database.ts';
import { allowedCaller, mockError, type RequestContext } from './repository.ts';
export interface MediaEditorialRepository {
	get(scope: MediaScope, kind: EditorialKind, id: string): Promise<EditorialRecord>;
	list(scope: MediaScope): Promise<EditorialIndex>;
	save(
		scope: MediaScope,
		kind: EditorialKind,
		id: string,
		revision: number,
		draft: EditorialDetails,
	): Promise<EditorialRecord>;
	publish(scope: MediaScope, kind: EditorialKind, id: string, revision: number): Promise<EditorialRecord>;
	block(
		scope: MediaScope,
		kind: EditorialKind,
		id: string,
		revision: number,
		blocked: boolean,
	): Promise<EditorialRecord>;
	affected(
		scope: MediaScope,
		kind: EditorialKind,
		id: string,
	): Promise<{
		count: number;
		offers: number;
		paid: number;
		links: { planId: string; recipientId: string; through: string }[];
	}>;
}
const base = (scope: MediaScope) => '/media/' + scope + '/editorial';
const item = (scope: MediaScope, kind: EditorialKind, id: string) => base(scope) + '/' + kind + '/' + id;
export function mediaEditorialRepository(
	api: ApiClient | null,
	db: WorkspaceCache,
	ctx: RequestContext,
): MediaEditorialRepository {
	if (api)
		return {
			get: (s, k, id) => api.request('GET', item(s, k, id)),
			list: (s) => api.request('GET', base(s)),
			save: (s, k, id, revision, draft) => api.request('PUT', item(s, k, id), { revision, draft }),
			publish: (s, k, id, revision) => api.request('POST', item(s, k, id) + '/publish', { revision }),
			block: (s, k, id, revision, blocked) => api.request('PUT', item(s, k, id) + '/blocked', { revision, blocked }),
			affected: (s, k, id) => api.request('GET', item(s, k, id) + '/affected-plans'),
		};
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
			Object.keys(d.fields).some((key) => !allowed.includes(key)) ||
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
		if (d.entries.some((e) => !video(e.mediaVersionId))) invalid();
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
					categories,
					publicCatalog,
					records: records.map(({ draft, ...r }) => ({ ...r, title: draft.title })),
					published: published.map(({ draft, ...r }) => ({
						...r,
						draft: {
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
				if (!parsed.success) invalid();
				check(lib, scope, kind, id, parsed.data.draft, rec?.draft);
				if (rec) {
					rec.draft = parsed.data.draft;
					rec.revision++;
					return rec;
				}
				const created = { id, kind, revision: 1, blocked: false, currentVersionId: null, draft: parsed.data.draft };
				lib.records.push(created);
				return created;
			}, ['mediaEditorial']),
		publish: (scope, kind, id, revision) =>
			db.request(() => {
				const lib = library(scope, 'publish'),
					r = find(lib.records, kind, id, revision);
				if (!r || r.blocked || (kind === 'playlist' && !r.draft.entries.length)) invalid();
				check(lib, scope, kind, id, r.draft, r.draft);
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
