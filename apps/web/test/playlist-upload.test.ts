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

it('retries the second file in place and preserves the original playlist when responses arrive out of order', async () => {
	const api = { save: vi.fn(), get: vi.fn(), publish: vi.fn() };
	const target = new PlaylistDraft(api, String),
		other = new PlaylistDraft(api, String);
	const files = ['Eins', 'Zwei'].map((n) => new File(['test'], n + '.mp4', { type: 'video/mp4' }));
	const first = enqueueUpload(target, files[0]!),
		second = enqueueUpload(target, files[1]!);
	const gate = Promise.withResolvers<MediaUploadView>();
	const ready = (id: string): MediaUploadView => ({
		id,
		status: 'ready',
		receivedParts: [],
		sizeBytes: 4,
		assetId: 'asset',
		failure: null,
	});
	const refresh = vi.fn();
	const send = vi
		.fn()
		.mockReturnValueOnce(gate.promise)
		.mockRejectedValueOnce(Error('offline'))
		.mockResolvedValueOnce(ready(second.id));
	const service = { send, get: vi.fn(), retry: vi.fn() };
	const pending = first.run(service, files[0], refresh, 'invalid');
	await second.run(service, files[1], refresh, 'invalid');
	expect(second.state).toBe('failed');
	await second.run(service, undefined, refresh, 'invalid');
	expect(second.state).toBe('ready');
	gate.resolve(ready(first.id));
	await pending;
	expect(first.state).toBe('ready');
	expect(refresh).toHaveBeenCalledTimes(2);
	expect(target.draft.entries.map((e) => e.mediaVersionId)).toEqual([first.id, second.id]);
	expect(other.draft.entries).toHaveLength(0);
	target.dispose();
	other.dispose();
});
