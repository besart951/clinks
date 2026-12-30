import { identifyEntries, writeEditorial } from '@clinks/contracts/media-editorial';
import { newId } from '@clinks/domain/ids';
import type { TableRequest } from '../../data/database.ts';
import type { MediaEditorialRepository } from '../../data/media/editorial.ts';
import { type RequestContext } from '../../data/repository.ts';
import { validDemoDraft } from './editorial-check.ts';
import { publishDemoSources } from './editorial-sources.ts';
import { exampleVideo } from './examples.ts';
import { currentCaller, sameCaller } from '../../data/session-scope.ts';
import { mockError } from '../repository.ts';
import type { PlanSource } from './plan-store.ts';
import { editorialImpact } from './editorial-impact.ts';
import { editorialIndex } from './editorial-index.ts';
import { editorialAccess } from './editorial-library.ts';

export function demoMediaEditorial(db: TableRequest, ctx: RequestContext, plans: PlanSource): MediaEditorialRepository {
	const { library, invalid, editable, record, missing } = editorialAccess(db, ctx);
	return {
		async examples() {
			const expected = currentCaller(ctx);
			const { addExamples } = await import('./example-playlists.ts');
			return db.request(() => {
				if (!sameCaller(ctx, expected)) throw mockError(ctx, 'unauthorized', 'error.unauthorized');
				library('physio', 'publish', true);
				addExamples(library('physio', 'edit'), ctx);
			}, ['mediaEditorial']);
		},
		preview: (scope, id) => {
			const lib = library(scope, 'read');
			const source = lib.sources.find((s) => s.id === id);
			if (!source || lib.records.some((r) => r.id === source.assetId && r.blocked)) return missing();
			return { url: exampleVideo(id), expires: Infinity, demo: true };
		},
		get: (scope, kind, id) => db.request(() => record(library(scope, 'read').records, kind, id)),
		list: (scope) => db.request(() => editorialIndex(db, library(scope, 'read', true)), ['mediaEditorial']),
		save: (scope, kind, id, revision, draft) =>
			db.request(() => {
				const lib = library(scope, 'edit', true),
					rec = editable(lib.records, kind, id, revision);
				const parsed = writeEditorial.safeParse({ revision, draft });
				if (!parsed.success || !identifyEntries(parsed.data.draft, () => newId<string>(), rec?.draft)) return invalid();
				if (
					!validDemoDraft(lib, { scope, kind, id, publishing: false, draft: parsed.data.draft }, rec?.draft.categories)
				)
					invalid();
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
					r = record(lib.records, kind, id, revision);

				if (r.blocked) invalid();
				if (r.draft.entries.some((e) => e.pendingTitle)) {
					library(scope, 'edit');
					publishDemoSources(lib, r.draft, invalid);
				}
				if (!validDemoDraft(lib, { scope, kind, id, publishing: true, draft: r.draft }, r.draft.categories))
					return invalid();
				const versionId = newId<string>();
				lib.published.push({ id: versionId, kind, ownerId: id, draft: structuredClone(r.draft) });
				r.currentVersionId = versionId;
				r.revision++;
				return r;
			}, ['mediaEditorial']),
		block: (scope, kind, id, revision, blocked) =>
			db.request(() => {
				const r = record(library(scope, 'publish').records, kind, id, revision);

				if (r.blocked !== blocked) {
					r.blocked = blocked;
					r.revision++;
				}
				return r;
			}, ['mediaEditorial']),
		affected: (scope, kind, id) =>
			db.request(() => {
				const lib = library(scope, 'publish');
				record(lib.records, kind, id);

				return editorialImpact(db, ctx, plans, lib, kind, id);
			}),
	};
}
