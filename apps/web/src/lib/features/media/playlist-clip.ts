import {
	entryText,
	type EditorialIndex,
	type MediaLocale,
	type PlaylistEntry,
} from '@clinks/contracts/media-editorial';
export function clipFor(index: EditorialIndex, entry: PlaylistEntry, locale: MediaLocale) {
	if (entry.pendingTitle) {
		const src = index.sources.find((s) => s.id === entry.mediaVersionId);
		if (!src) return;
		return {
			versionId: src.id,
			title: entry.texts?.[locale]?.title || entry.pendingTitle,
			instructions: entry.texts?.[locale]?.instructions ?? '',
			duration: src.durationSeconds,
			cover: undefined,
			repetitions: entry.repetitions,
			pauseSeconds: entry.pauseSeconds,
		};
	}
	const video = index.published.find((v) => v.kind === 'video' && v.id === entry.mediaVersionId);
	if (!video || index.records.some((r) => r.id === video.ownerId && r.blocked)) return;
	const v = video.draft;
	if (!v.sourceVersionId) return;
	const text = entryText(v, entry);
	return {
		versionId: v.sourceVersionId,
		title: text.translations?.[locale]?.title || text.title,
		instructions: text.translations?.[locale]?.instructions || text.instructions,
		cover: v.cover,
		duration: index.sources.find((s) => s.id === v.sourceVersionId)?.durationSeconds,
		pauseSeconds: entry.pauseSeconds,
		repetitions: entry.repetitions,
	};
}
