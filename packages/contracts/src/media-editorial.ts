import { z } from 'zod';
import { mediaVersionView } from './media.ts';
export const editorialKind = z.enum(['video', 'playlist']);
export type EditorialKind = z.infer<typeof editorialKind>;
const uuid = z.uuidv7();
export const editorialAccess = z.strictObject({
	publicListing: z.boolean(),
	freePlayback: z.boolean(),
	personalEligible: z.boolean(),
	packageEligible: z.boolean(),
});
// Explicit cover art is part of the publication, including public listings.
export const mediaCover = z
	.string()
	.max(48000)
	.regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/u);
const short = z.string().trim().max(240);
const editorialFields = z.strictObject({
	bodyRegion: short.optional(),
	equipment: short.optional(),
	exerciseGoal: short.optional(),
	trainingTopic: short.optional(),
	audience: short.optional(),
});
export const mediaLocale = z.enum(['de', 'fr', 'it', 'en']);
export type MediaLocale = z.infer<typeof mediaLocale>;
const editorialTranslation = z.strictObject({
	title: short,
	instructions: z.string().trim().max(5000),
	fields: editorialFields,
});
export const viewerTranslations = z
	.partialRecord(mediaLocale, editorialTranslation.pick({ title: true, instructions: true }))
	.optional();
export type ViewerTranslations = z.infer<typeof viewerTranslations>;

/** Project only the text a viewer may see. A listing never grants access to instructions. */
export function viewerText(translations: ViewerTranslations | null, instructions = false): ViewerTranslations {
	if (!translations) return;
	return Object.fromEntries(
		Object.entries(translations).map(([key, value]) => [
			key,
			{ title: value.title, instructions: instructions ? value.instructions : '' },
		]),
	);
}

export const playlistEntry = z.strictObject({
	entryId: uuid.optional(),
	texts: viewerTranslations,
	regions: short.optional(),
	pendingTitle: short.min(1).optional(),
	mediaVersionId: uuid,
	pauseSeconds: z.int().min(0).max(3600),
	repetitions: z.int().min(1).max(100),
});
export type PlaylistEntry = z.infer<typeof playlistEntry>;

// Immutable versions already carry entries in their details. Only project viewer-safe copy.
export function entryText(
	video: { title: string; instructions: string; language: string; translations?: ViewerTranslations | null },
	entry?: PlaylistEntry | null,
) {
	const translations = viewerText(video.translations, true) ?? {};
	const primary = mediaLocale.safeParse(video.language.split('-')[0]).data;
	const original = primary && entry?.texts?.[primary];
	for (const lang of mediaLocale.options) {
		const own = entry?.texts?.[lang];
		const base = translations[lang];
		if (own)
			translations[lang] = {
				title: own.title || base?.title || '',
				instructions: own.instructions || base?.instructions || '',
			};
	}
	return {
		entryId: entry?.entryId,
		title: original?.title || video.title,
		instructions: original?.instructions || video.instructions,
		translations: Object.keys(translations).length ? translations : undefined,
	};
}

export function identifyEntries(draft: EditorialDetails, make: () => string, previous?: EditorialDetails) {
	const seen = new Set<string>();
	for (const entry of draft.entries) {
		if (
			!entry.entryId &&
			previous?.entries.some((e) => e.entryId && e.mediaVersionId === entry.mediaVersionId && e.texts)
		)
			return false;
		entry.entryId ??= make();
		if (seen.has(entry.entryId)) return false;
		seen.add(entry.entryId);
	}
	return true;
}

export function regions(values: (string | undefined | null)[]) {
	return [
		...new Set(
			values.flatMap(
				(v) =>
					v
						?.split(',')
						.map((s) => s.trim())
						.filter(Boolean) ?? [],
			),
		),
	].sort((a, b) => a.localeCompare(b));
}
export const editorialDetails = z.strictObject({
	inSubscription: z.boolean().optional(),
	cover: mediaCover.optional(),
	title: z.string().trim().min(1).max(240),
	language: z.string().trim().min(2).max(35),
	instructions: z.string().trim().max(5000),
	categories: z
		.array(uuid)
		.max(200)
		.refine((ids) => new Set(ids).size === ids.length),
	fields: editorialFields,
	translations: z.partialRecord(mediaLocale, editorialTranslation).optional(),
	captions: z
		.string()
		.max(125000)
		.refine((s) => !s || /^WEBVTT(?:[ \t][^\r\n]*)?\r?\n(?:\r?\n|$)/.test(s)),
	sourceVersionId: uuid.nullable(),
	trailerVersionId: uuid.nullable(),
	entries: z.array(playlistEntry).max(200),
	...editorialAccess.shape,
});
export type EditorialDetails = z.infer<typeof editorialDetails>;
export const writeEditorial = z.strictObject({ revision: z.int().nonnegative(), draft: editorialDetails });
export const editorialRecord = z.object({
	id: uuid,
	kind: editorialKind,
	revision: z.int().positive(),
	blocked: z.boolean(),
	currentVersionId: uuid.nullable(),
	draft: editorialDetails,
});
export type EditorialRecord = z.infer<typeof editorialRecord>;
const pickerDetails = editorialDetails.pick({
	inSubscription: true,
	instructions: true,
	translations: true,
	fields: true,
	cover: true,
	sourceVersionId: true,
	title: true,
	language: true,
	publicListing: true,
	freePlayback: true,
	personalEligible: true,
	packageEligible: true,
});
export const editorialPublished = z.object({ id: uuid, kind: editorialKind, ownerId: uuid, draft: pickerDetails });
export type EditorialPublished = z.infer<typeof editorialPublished>;
export const editorialIndex = z.object({
	sources: z.array(mediaVersionView),
	regions: z.array(short).optional(),
	activeSubscription: z.boolean().optional(),
	publicCatalog: z.boolean(),
	records: z.array(
		editorialRecord.omit({ draft: true }).extend({
			title: z.string(),
			cover: mediaCover.nullish(),
			count: z.int().nonnegative(),
			unpublished: z.boolean(),
			...editorialAccess.shape,
		}),
	),
	published: z.array(editorialPublished),
	categories: z.array(z.object({ id: uuid, name: z.string(), archived: z.boolean() })),
});
export type EditorialIndex = z.infer<typeof editorialIndex>;
export const editorialChange = z.strictObject({ revision: z.int().positive() });
export const editorialBlock = editorialChange.extend({ blocked: z.boolean() });
export function newEditorialDraft(
	title = '',
	sourceVersionId: string | null = null,
	language = 'de-CH',
): EditorialDetails {
	return {
		title,
		sourceVersionId,
		language,
		instructions: '',
		categories: [],
		fields: {},
		captions: '',
		trailerVersionId: null,
		entries: [],
		publicListing: false,
		freePlayback: false,
		personalEligible: false,
		packageEligible: false,
	};
}
