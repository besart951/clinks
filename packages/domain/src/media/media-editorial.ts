import { mediaProfiles, type MediaScope } from './media.ts';

type EditorialText = { fields: Readonly<Record<string, string | undefined>> };
type Content = EditorialText & {
	translations?: Readonly<Record<string, EditorialText | undefined>>;
	inSubscription?: boolean;
	packageEligible: boolean;
	sourceVersionId: string | null;
	trailerVersionId: string | null;
	categories: readonly string[];
	captions: string;
	entries: readonly { mediaVersionId: string; pendingTitle?: string }[];
};

export interface EditorialChange {
	scope: MediaScope;
	kind: 'video' | 'playlist';
	id: string;
	draft: Content;
	publishing: boolean;
}

export interface EditorialVideo {
	id: string;
	assetId: string;
	blocked: boolean;
	currentVersionId: string | null;
	freePlayback: boolean;
	publicListing: boolean;
	packageEligible: boolean;
}

/** Pending uploads can only exist in a private Physio draft. Publication resolves them before validation. */
export function validEditorialContent({ scope, kind, publishing, draft }: EditorialChange) {
	if (draft.inSubscription && (scope !== 'physio' || kind !== 'playlist' || (publishing && !draft.packageEligible)))
		return false;
	const allowed: readonly string[] = mediaProfiles[scope].fields;
	for (const text of [draft, ...Object.values(draft.translations ?? {})]) {
		if (text && Object.keys(text.fields).some((key) => !allowed.includes(key))) return false;
	}
	if (kind === 'video') return !!draft.sourceVersionId && !draft.entries.length;
	if (draft.sourceVersionId || draft.captions || (publishing && !draft.entries.length)) return false;
	return (scope === 'physio' && !publishing) || !draft.entries.some((entry) => entry.pendingTitle);
}

/** An archived category can stay on its existing draft, but cannot be added to another. */
export function validEditorialCategories(
	selected: readonly string[],
	available: readonly { id: string; archived: boolean }[],
	previous: readonly string[] = [],
) {
	const categories = new Map(available.map((row) => [row.id, row]));
	return selected.every((id) => {
		const category = categories.get(id);
		return category && (!category.archived || previous.includes(id));
	});
}

/** A playlist may repeat a version. The repository only needs to load it once. */
export function editorialVideoIds(draft: Pick<Content, 'entries' | 'trailerVersionId'>) {
	const ids = new Set(draft.entries.filter((entry) => !entry.pendingTitle).map((entry) => entry.mediaVersionId));
	if (draft.trailerVersionId) ids.add(draft.trailerVersionId);
	return [...ids];
}

export function validEditorialVideos(
	{ id, kind, draft, publishing }: EditorialChange,
	rows: readonly EditorialVideo[],
) {
	const videos = new Map(rows.map((video) => [video.id, video]));
	for (const entry of draft.entries) {
		if (entry.pendingTitle) continue;
		const video = videos.get(entry.mediaVersionId);
		if (!video || video.blocked || (publishing && draft.inSubscription && !video.packageEligible)) return false;
	}
	if (!draft.trailerVersionId) return true;
	const trailer = videos.get(draft.trailerVersionId);
	return (
		!!trailer &&
		!trailer.blocked &&
		trailer.freePlayback &&
		trailer.publicListing &&
		trailer.id === trailer.currentVersionId &&
		(kind !== 'video' || trailer.assetId !== id)
	);
}
