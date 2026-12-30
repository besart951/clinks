import { type EditorialKind } from '@clinks/contracts/media-editorial';
import { type RequestContext } from '../../data/repository.ts';
import { affectedMockPlans } from './plan-index.ts';
import type { PlanSource } from './plan-store.ts';
import type { TableReader } from '../../data/database.ts';
import { type EditorialLibrary } from './editorial-library.ts';

export function editorialImpact(
	db: TableReader,
	ctx: RequestContext,
	plans: PlanSource,
	lib: EditorialLibrary,
	kind: EditorialKind,
	id: string,
) {
	const { scope } = lib;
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
				o.tenantId === lib.tenantId && o.scope === scope && o.versions.at(-1)?.items.some((i) => targetIds.has(i.id)),
		).length;
	return { ...affectedMockPlans(plans, db, ctx, scope, kind, id), offers, paid: 0 };
}
