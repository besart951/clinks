import { newEditorialDraft, type EditorialDetails, type EditorialKind } from '@clinks/contracts/media-editorial';
import { newId } from '@clinks/domain/ids';
import type { Tables } from '../data/database.ts';
import type { RequestContext } from '../data/repository.ts';
import fallback from '../assets/media-player-demo.webm?url';

const videos = import.meta.glob<string>('./exercises/*.webm', { query: '?url', import: 'default', eager: true });
const images = import.meta.glob<string>('./exercises/*.jpg', { query: '?inline', import: 'default', eager: true });
// Stable fixture identifiers let the separate public demo play the same example without access to the workspace.
const fixture = (i: number) => '019b0000-0000-7000-8000-0000000000' + String(i).padStart(2, '0');
export function exampleClip(source: string | null) {
	if (!source) return {};
	const i = Number(source.slice(-2));
	return source === fixture(i) && i < 6 ? { example: i } : {};
}
export function exampleVideo(id: string, example?: number) {
	if (example !== undefined) return videos['./exercises/media' + example + '.webm'] ?? fallback;
	const i = Number(id.slice(-2));
	return id === fixture(i) ? (videos['./exercises/media' + (i % 6) + '.webm'] ?? fallback) : fallback;
}
export function addExamples(lib: Tables['mediaEditorial'], ctx: RequestContext) {
	if (lib.sources.some((s) => s.id === fixture(0))) return;
	function add(kind: EditorialKind, id: string, draft: EditorialDetails, version: string | null) {
		lib.records.push({ kind, id, draft, revision: 1, currentVersionId: version, blocked: false });
		if (version) lib.published.push({ id: version, kind, ownerId: id, draft: structuredClone(draft) });
	}
	for (let i = 0; i < 6; i++) {
		const id = fixture(i),
			assetId = newId<string>(),
			title = ctx.localize(
				[
					'ui.ws.studio.video_raise',
					'ui.ws.studio.video_curl',
					'ui.ws.studio.video_relax',
					'ui.ws.studio.video_together',
					'ui.ws.studio.video_alternate',
					'ui.ws.studio.video_forearms',
				][i],
			);
		lib.sources.push({ id, assetId, title, language: 'de-CH', scope: 'physio', durationSeconds: 8 });
		const free = [2, 4, 5].includes(i);
		add(
			'video',
			assetId,
			{
				...newEditorialDraft(title, id),
				cover: images['./exercises/clip' + i + '.jpg'],
				personalEligible: true,
				packageEligible: true,
				publicListing: free,
				freePlayback: free,
			},
			fixture(i + 6),
		);
	}
	[
		[0, 1, 2],
		[4, 2],
		[3, 1, 5],
		[5, 2],
	].forEach((ids, i) => {
		const draft = newEditorialDraft(
			ctx.localize(
				[
					'ui.ws.studio.playlist_arms',
					'ui.ws.studio.playlist_break',
					'ui.ws.studio.playlist_strength',
					'ui.ws.studio.playlist_desk',
				][i],
			),
		);
		draft.entries = ids.map((v, j) => ({
			mediaVersionId: fixture(v + 6),
			pauseSeconds: !i && !j ? 2 : 0,
			repetitions: !i && j === 1 ? 2 : 1,
		}));
		add(
			'playlist',
			newId(),
			{
				...draft,
				cover: images['./exercises/clip' + ids[0] + '.jpg'],
				personalEligible: i !== 2,
				publicListing: i === 1 || i === 2,
				freePlayback: i === 1,
				packageEligible: i === 2,
			},
			i === 3 ? null : newId(),
		);
	});
}
