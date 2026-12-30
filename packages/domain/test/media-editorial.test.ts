import { expect, it } from 'vitest';
import {
	editorialVideoIds,
	validEditorialContent,
	validEditorialCategories,
	validEditorialVideos,
	type EditorialChange,
	type EditorialVideo,
} from '../src/media/media-editorial.ts';

const video: EditorialVideo = {
	id: 'v1',
	assetId: 'a',
	currentVersionId: 'v1',
	blocked: false,
	publicListing: true,
	freePlayback: true,
	packageEligible: true,
};
const draft: EditorialChange['draft'] = {
	fields: { bodyRegion: 'Knie' },
	sourceVersionId: null,
	trailerVersionId: null,
	captions: '',
	categories: [],
	entries: [{ mediaVersionId: video.id }],
	packageEligible: true,
};
const edit: EditorialChange = { id: 'p', kind: 'playlist', scope: 'physio', publishing: false, draft };
it('keeps translated fields, draft uploads and subscription inclusion inside their profile', () => {
	expect(validEditorialContent(edit)).toBe(true);
	expect(
		validEditorialContent({ ...edit, draft: { ...draft, translations: { it: { fields: { trainingTopic: 'X' } } } } }),
	).toBe(false);
	const pending = { ...draft, fields: {}, entries: [{ mediaVersionId: 'private', pendingTitle: 'X' }] };
	expect(validEditorialContent({ ...edit, draft: pending })).toBe(true);
	expect(validEditorialContent({ ...edit, scope: 'spitex', draft: pending })).toBe(false);
	expect(validEditorialContent({ ...edit, publishing: true, draft: pending })).toBe(false);
	const source = { ...draft, entries: [], sourceVersionId: 'file' };
	expect(validEditorialContent({ ...edit, kind: 'video', draft: source })).toBe(true);
	expect(validEditorialContent({ ...edit, kind: 'video', draft: { ...source, inSubscription: true } })).toBe(false);
	expect(validEditorialContent({ ...edit, publishing: true, draft: { ...draft, entries: [] } })).toBe(false);
});
it('allows an existing archived category and rejects a missing one', () => {
	const categories = [{ id: 'x', archived: true }];
	expect(validEditorialCategories(['x'], categories)).toBe(false);
	expect(validEditorialCategories(['x'], categories, ['x'])).toBe(true);
	expect(validEditorialCategories(['x'], [], ['x'])).toBe(false);
});
it('loads repeated entries once, then checks every published subscription item', () => {
	const paid = { ...edit, draft: { ...draft, inSubscription: true, entries: [...draft.entries, ...draft.entries] } };
	expect(editorialVideoIds(paid.draft)).toEqual(['v1']);
	const limited = { ...video, packageEligible: false };
	expect(validEditorialVideos(paid, [limited])).toBe(true);
	expect(validEditorialVideos({ ...paid, publishing: true }, [limited])).toBe(false);
	expect(validEditorialVideos(paid, [{ ...video, blocked: true }])).toBe(false);
	expect(validEditorialVideos(paid, [])).toBe(false);
});
it('restricts trailers to current, public, free versions of another video', () => {
	const target = {
		...edit,
		kind: 'video' as const,
		draft: { ...draft, sourceVersionId: 'source', entries: [], trailerVersionId: video.id },
	};
	expect(validEditorialVideos(target, [video])).toBe(true);
	for (const change of [
		{ blocked: true },
		{ publicListing: false },
		{ freePlayback: false },
		{ currentVersionId: 'new' },
		{ assetId: target.id },
	]) {
		expect(validEditorialVideos(target, [{ ...video, ...change }])).toBe(false);
	}
});
