import { newEditorialDraft, type EditorialDetails } from '@clinks/contracts/media-editorial';
import { newId } from '@clinks/domain/ids';
import type { Tables } from '../../data/database.ts';

export function publishDemoSources(lib: Tables['mediaEditorial'], draft: EditorialDetails, invalid: () => never) {
	if (lib.scope !== 'physio') invalid();
	const pending = draft.entries.filter((e) => e.pendingTitle);
	const ready = new Map<string, (typeof lib.sources)[number]>();
	for (const e of pending) {
		const source = lib.sources.find((v) => v.id === e.mediaVersionId);
		if (!source) invalid();
		ready.set(source.id, source);
	}
	for (const source of ready.values()) {
		if (lib.records.some((row) => row.kind === 'video' && row.id === source.assetId)) invalid();
		const video = {
			...newEditorialDraft(source.title, source.id, source.language),
			personalEligible: draft.personalEligible,
			packageEligible: draft.packageEligible,
		};
		const version = newId<string>();
		lib.records.push({
			id: source.assetId,
			kind: 'video',
			revision: 2,
			currentVersionId: version,
			blocked: false,
			draft: video,
		});
		lib.published.push({ id: version, ownerId: source.assetId, kind: 'video', draft: structuredClone(video) });
		for (const e of pending.filter((e) => e.mediaVersionId === source.id)) {
			e.mediaVersionId = version;
			delete e.pendingTitle;
		}
	}
}
