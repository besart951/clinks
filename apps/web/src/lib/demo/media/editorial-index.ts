import type { EditorialDetails, EditorialIndex } from '@clinks/contracts/media-editorial';
import { regions } from '@clinks/contracts/media-editorial';
import { canonicalJson } from '@clinks/domain/canonical-json';
import type { TableReader } from '../../data/database.ts';
import { type EditorialLibrary } from './editorial-library.ts';

function publicationDetails(draft: EditorialDetails): EditorialIndex['published'][number]['draft'] {
	return {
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
	};
}

export function editorialIndex(db: TableReader, lib: EditorialLibrary): EditorialIndex {
	const { sources, records, published, categories, publicCatalog, scope, tenantId } = lib;
	const versions = new Map(published.map((p) => [p.id, p.draft]));
	return {
		sources,
		activeSubscription: db
			.table('mediaOffers')
			.some((o) => o.tenantId === tenantId && o.scope === scope && o.versions.at(-1)?.practiceSubscription),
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
				!r.currentVersionId || canonicalJson(draft) !== canonicalJson(versions.get(r.currentVersionId) ?? null),
			count: draft.entries.length,
			publicListing: draft.publicListing,
			freePlayback: draft.freePlayback,
			personalEligible: draft.personalEligible,
			packageEligible: draft.packageEligible,
			title: draft.title,
		})),
		published: published.map(({ draft, ...item }) => ({ ...item, draft: publicationDetails(draft) })),
	};
}
