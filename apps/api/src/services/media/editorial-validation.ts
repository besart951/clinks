import type { Tx } from '@clinks/db/scope';
import { ApiError } from '../../errors.ts';
import { editorialSources } from './editorial-reads.ts';
import {
	editorialVideoIds,
	validEditorialContent,
	validEditorialCategories,
	validEditorialVideos,
	type EditorialChange,
} from '@clinks/domain/media-editorial';

export const invalid = () => new ApiError(400, 'error.validation');

export async function validateDraft(tx: Tx, tenantId: string, change: EditorialChange, previous?: readonly string[]) {
	const { scope, kind, id, draft } = change;
	if (!validEditorialContent(change)) throw invalid();
	if (draft.categories.length) {
		const rows = await tx
			.selectFrom('mediaCategories')
			.select(['id', 'archived'])
			.where('tenantId', '=', tenantId)
			.where('scope', '=', scope)
			.where('id', 'in', draft.categories)
			.execute();

		if (!validEditorialCategories(draft.categories, rows, previous)) throw invalid();
	}
	const source = draft.sourceVersionId
		? await editorialSources(tx, tenantId, scope)
				.where('v.id', '=', draft.sourceVersionId)
				.where('v.assetId', '=', id)
				.executeTakeFirst()
		: null;

	if (kind === 'video' && !source) throw invalid();
	const ids = editorialVideoIds(draft);
	if (ids.length) {
		const rows = await tx
			.selectFrom('mediaVersionPublications as p')
			.innerJoin('mediaEditorialAssets as a', 'a.id', 'p.assetId')
			.select([
				'p.id',
				'a.blocked',
				'p.packageEligible',
				'p.freePlayback',
				'p.publicListing',
				'a.currentVersionId',
				'p.assetId',
			])
			.where('p.scope', '=', scope)
			.where('p.tenantId', '=', tenantId)
			.where('p.id', 'in', ids)
			.execute();

		if (!validEditorialVideos(change, rows)) throw invalid();
	}
	return source;
}
