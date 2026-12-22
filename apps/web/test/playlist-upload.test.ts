import { expect, it, vi } from 'vitest';
import { PlaylistDraft } from '../src/lib/features/media/playlist-draft.svelte.ts';
import { enqueueUpload } from '../src/lib/features/media/playlist-upload.svelte.ts';
import type { MediaUploadView } from '@clinks/contracts/media-uploads';
it('pins the pending row to its playlist and ignores completion after removal', async () => {
	const api = { save: vi.fn(), get: vi.fn(), publish: vi.fn() };
	const a = new PlaylistDraft(api, String),
		b = new PlaylistDraft(api, String);
	const upload = enqueueUpload(a, new File(['test'], 'Test.mp4', { type: 'video/mp4' }));
	a.uploads.set(upload.entryId, upload);
	const gate = Promise.withResolvers<MediaUploadView>();
	const refresh = vi.fn();
	const done = upload.run({ send: () => gate.promise, get: vi.fn(), retry: vi.fn() }, undefined, refresh, 'invalid');
	expect(a.draft.entries[0]?.pendingTitle).toBe('Test');
	a.remove(a.draft.entries[0]!);
	gate.resolve({ id: upload.id, status: 'ready', receivedParts: [], sizeBytes: 4, assetId: 'asset', failure: null });
	await done;
	expect(refresh).not.toHaveBeenCalled();
	expect(a.draft.entries).toHaveLength(0);
	expect(b.draft.entries).toHaveLength(0);
	a.dispose();
	b.dispose();
});
