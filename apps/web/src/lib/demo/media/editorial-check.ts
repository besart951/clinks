import {
	validEditorialContent,
	validEditorialVideos,
	validEditorialCategories,
	editorialVideoIds,
	type EditorialChange,
	type EditorialVideo,
} from '@clinks/domain/media-editorial';
import type { LibrarySettings } from '@clinks/contracts/media-settings';
import type { Tables } from '../../data/database.ts';

type Library = Tables['mediaEditorial'] & Pick<LibrarySettings, 'categories'>;

export function validDemoDraft(lib: Library, change: EditorialChange, previous?: readonly string[]) {
	const { kind, id, draft } = change;
	if (!validEditorialContent(change) || !validEditorialCategories(draft.categories, lib.categories, previous))
		return false;
	if (kind === 'video' && !lib.sources.some((source) => source.id === draft.sourceVersionId && source.assetId === id))
		return false;
	const selected = new Set(editorialVideoIds(draft));
	if (!selected.size) return true;
	const owners = new Map(lib.records.filter((record) => record.kind === 'video').map((record) => [record.id, record]));
	const videos: EditorialVideo[] = [];
	for (const version of lib.published) {
		if (version.kind !== 'video' || !selected.has(version.id)) continue;
		const owner = owners.get(version.ownerId);
		if (!owner) continue;
		const { freePlayback, publicListing, packageEligible } = version.draft;
		videos.push({
			id: version.id,
			assetId: owner.id,
			blocked: owner.blocked,
			currentVersionId: owner.currentVersionId,
			freePlayback,
			publicListing,
			packageEligible,
		});
	}
	return validEditorialVideos(change, videos);
}
