import { catalogItem, type CatalogDetail, type CatalogItem } from './media-catalog.ts';
import { entryText, viewerText, type PlaylistEntry, type ViewerTranslations } from './media-editorial.ts';

type Text = { title: string; language: string; instructions: string; translations?: ViewerTranslations | null };
export type ListedItem = Omit<CatalogItem, 'translations'> & Pick<Text, 'translations'>;
export type ListedVideo = Text & Pick<ListedItem, 'id' | 'cover' | 'free'>;
export type ListedEntry = ListedVideo &
	Pick<PlaylistEntry, 'pauseSeconds' | 'repetitions'> & { entry: PlaylistEntry | null };

export function catalogSummary(item: ListedItem): CatalogItem {
	return catalogItem.parse({ ...item, translations: viewerText(item.translations) });
}

type Clip = CatalogDetail['clips'][number];
function singleVideo(video: ListedVideo): Clip {
	return {
		versionId: video.id,
		title: video.title,
		instructions: video.instructions,
		translations: viewerText(video.translations, true),
		...('cover' in video ? { cover: video.cover } : {}),
		repetitions: 1,
		pauseSeconds: 0,
	};
}

/** Each missing or inaccessible exercise counts once, including repeated uses of a video.
 * Never spread editorial metadata or an entry's private coaching notes into the public result. */
export function catalogProjection(
	item: ListedItem & Pick<Text, 'instructions'>,
	entries: readonly (ListedEntry | null)[],
	trailer: ListedVideo | null,
): CatalogDetail {
	const clips: Clip[] = [];
	let restrictedEntries = 0;
	if (item.free && item.kind === 'video') clips.push(singleVideo(item));
	if (item.free && item.kind === 'playlist') {
		for (const exercise of entries) {
			if (!exercise?.free) {
				restrictedEntries++;
				continue;
			}
			clips.push({
				versionId: exercise.id,
				...(exercise.cover ? { cover: exercise.cover } : {}),
				...entryText(exercise, exercise.entry),
				pauseSeconds: exercise.pauseSeconds,
				repetitions: exercise.repetitions,
			});
		}
	}
	return {
		...catalogItem.parse({ ...item, translations: viewerText(item.translations, item.free) }),
		instructions: item.free ? item.instructions : '',
		clips,
		restrictedEntries,
		trailer: trailer?.free ? singleVideo(trailer) : null,
	};
}
