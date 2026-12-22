import { expect, it, vi } from 'vitest';
import { PlaylistDraft } from '../src/lib/features/media/playlist-draft.svelte.ts';
import { ApiError } from '../src/lib/data/api-error.ts';
import { newEditorialDraft, type EditorialRecord } from '@clinks/contracts/media-editorial';
function row(title: string, revision = 1): EditorialRecord {
	return {
		id: 'one',
		kind: 'playlist',
		draft: newEditorialDraft(title),
		revision,
		currentVersionId: null,
		blocked: false,
	};
}
it('queues later changes behind a slow write, then publishes the last confirmed revision', async () => {
	const gate = Promise.withResolvers<EditorialRecord>();
	const save = vi.fn().mockReturnValueOnce(gate.promise).mockResolvedValueOnce(row('three', 3));
	const publish = vi.fn().mockResolvedValue(row('three', 4));
	const d = new PlaylistDraft({ get: vi.fn(), save, publish }, String, row('one'));
	d.draft.title = 'two';
	d.changed();
	const first = d.flush();
	d.draft.title = 'three';
	d.changed();
	const last = d.publish();
	expect(save).toHaveBeenCalledTimes(1);
	gate.resolve(row('two', 2));
	await Promise.all([first, last]);
	expect(save.mock.calls[0]?.[4].title).toBe('two');
	expect(save.mock.calls[1]?.[3]).toBe(2);
	expect(publish).toHaveBeenCalledWith('physio', 'playlist', 'one', 3);
	expect(d.dirty).toBe(false);
});
it('keeps local changes during conflicts until the author chooses a version', async () => {
	const save = vi.fn().mockRejectedValue(new ApiError('conflict', 'conflict'));
	const publish = vi.fn();
	const d = new PlaylistDraft({ get: async () => row('theirs', 2), save, publish }, String, row('one'));
	d.draft.title = 'mine';
	d.changed();
	await d.flush();
	await d.publish();
	expect(d.conflict?.draft.title).toBe('theirs');
	expect(d.draft.title).toBe('mine');
	expect(publish).not.toHaveBeenCalled();
	d.resolve(false);
	expect(d.draft.title).toBe('theirs');
	expect(d.dirty).toBe(false);
});

it('saves edits made during publication against the new revision without publishing them', async () => {
	const gate = Promise.withResolvers<EditorialRecord>();
	const save = vi.fn().mockResolvedValue(row('next', 3));
	const publish = vi.fn().mockReturnValue(gate.promise);
	const d = new PlaylistDraft({ get: vi.fn(), save, publish }, String, row('live'));
	const release = d.publish();
	await vi.waitFor(() => expect(publish).toHaveBeenCalledOnce());
	d.draft.title = 'next';
	d.changed();
	await d.flush();
	expect(save).not.toHaveBeenCalled();
	gate.resolve(row('live', 2));
	await release;
	await d.flush();
	expect(save.mock.calls[0]?.[3]).toBe(2);
	expect(d.record?.draft.title).toBe('next');
	expect(publish).toHaveBeenCalledOnce();
});
