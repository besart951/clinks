import { createHash } from 'node:crypto';
import { sendSignedPart } from '../src/lib/data/media/part-transport.ts';
import { afterEach, expect, it, vi } from 'vitest';
import type { MediaUploadInput, MediaUploadView } from '@clinks/contracts/media-uploads';
import { MediaUploads } from '../src/lib/data/media/upload.ts';
import { ApiError } from '../src/lib/data/api-error.ts';
import { setup } from './support/demo.ts';

afterEach(() => vi.unstubAllGlobals());
const input: MediaUploadInput = { id: 'upload', title: 'Knie', mime: 'video/mp4', language: 'de-CH', sizeBytes: 4 };
const file = new File(['clip'], 'knee.mp4', { type: input.mime });
function editor() {
	const { context } = setupSignedIn();
	const controller = new AbortController();
	let version = 0;
	const calls: string[] = [];
	const progress = vi.fn();
	const upload: MediaUploadView = {
		id: input.id,
		status: 'uploading',
		receivedParts: [],
		assetId: 'asset',
		failure: null,
		sizeBytes: input.sizeBytes,
	};
	const confirm = vi.fn<() => { url: string | null }>(() => ({ url: null }));
	const direct = vi.fn(async () => true);
	const service = new MediaUploads(
		{
			localError: (key) => new ApiError('validation', key),
			async request<T>(method: string, path: string) {
				calls.push(method + ' ' + path);
				if (path.endsWith('parts/1') && method === 'POST') return confirm() as T;
				if (method === 'PUT') return undefined as T;
				return (path.endsWith('finish') ? { ...upload, status: 'queued' } : upload) as T;
			},
		},
		'physio',
		{ ...context, scopeVersion: () => version },
		direct,
	);
	const send = () => service.send(input, file, progress, controller.signal);
	return { send, controller, confirm, direct, progress, calls, upload, change: () => version++ };
}
function setupSignedIn() {
	const env = setup();
	env.as('besi@stille.ch', 'Stille Physio');
	return env;
}
it('does not reserve quota for a cancelled upload', async () => {
	const { send, controller, calls } = editor();
	controller.abort();
	await expect(send()).rejects.toMatchObject({ name: 'AbortError' });
	expect(calls).toEqual([]);
});
it('does not relay an authorized block after cancellation', async () => {
	const { send, confirm, controller, calls, progress } = editor();
	confirm.mockImplementation(() => {
		controller.abort();
		return { url: null };
	});
	await expect(send()).rejects.toMatchObject({ name: 'AbortError' });
	expect(calls).toHaveLength(2);
	expect(progress).not.toHaveBeenCalled();
});
it('keeps a pending block with its initiating session', async () => {
	const { send, confirm, change, calls } = editor();
	confirm.mockImplementation(() => {
		change();
		return { url: null };
	});
	await expect(send()).rejects.toMatchObject({ code: 'unauthorized' });
	expect(calls).toHaveLength(2);
});
it('sends a signed block without relaying it through the account client', async () => {
	const { send, confirm, direct, calls, progress } = editor();
	confirm.mockReturnValue({ url: 'https://example.test/part' });
	await expect(send()).resolves.toMatchObject({ status: 'queued' });
	expect(direct).toHaveBeenCalledOnce();
	expect(calls).toEqual([
		'POST /media/physio/uploads',
		'POST /media/physio/uploads/upload/parts/1',
		'POST /media/physio/uploads/upload/finish',
	]);
	expect(progress).toHaveBeenCalledExactlyOnceWith(1, 1);
});
it('rejects a different replacement file on resume before sending anything else', async () => {
	const { send, upload, calls } = editor();
	upload.receivedParts = [{ n: 1, checksum: 'different' }];
	await expect(send()).rejects.toThrow('error.media.file_mismatch');
	expect(calls).toHaveLength(1);
});
it('relays one original part before requesting processing', async () => {
	const { send, direct, calls, progress } = editor();
	await expect(send()).resolves.toMatchObject({ status: 'queued' });
	expect(calls).toEqual([
		'POST /media/physio/uploads',
		'POST /media/physio/uploads/upload/parts/1',
		'PUT /media/physio/uploads/upload/parts/1',
		'POST /media/physio/uploads/upload/finish',
	]);
	expect(direct).not.toHaveBeenCalled();
	expect(progress).toHaveBeenCalledExactlyOnceWith(1, 1);
});
it('skips acknowledged parts with the same checksum', async () => {
	const { send, upload, calls, progress } = editor();
	upload.receivedParts = [{ n: 1, checksum: createHash('sha256').update('clip').digest('base64') }];
	await expect(send()).resolves.toMatchObject({ status: 'queued' });
	expect(calls).toEqual(['POST /media/physio/uploads', 'POST /media/physio/uploads/upload/finish']);
	expect(progress).toHaveBeenCalledExactlyOnceWith(1, 1);
});
it('stops before finishing a cancelled direct upload', async () => {
	const { send, confirm, controller, direct, progress, calls } = editor();
	confirm.mockReturnValue({ url: 'https://example.test/part' });
	direct.mockImplementation(async () => {
		controller.abort();
		return true;
	});
	await expect(send()).rejects.toMatchObject({ name: 'AbortError' });
	expect(calls).toHaveLength(2);
	expect(progress).not.toHaveBeenCalled();
});
it('sends only the signed checksum, data and abort signal to external storage', async () => {
	const { signal } = new AbortController();
	const storage = vi.fn(async () => new Response(null, { status: 503 }));
	vi.stubGlobal('fetch', storage);
	expect(await sendSignedPart('https://example.test/part', file, 'digest', signal)).toBeFalsy();
	expect(storage).toHaveBeenCalledExactlyOnceWith('https://example.test/part', {
		method: 'PUT',
		body: file,
		signal,
		credentials: 'omit',
		referrerPolicy: 'no-referrer',
		headers: { 'x-amz-checksum-sha256': 'digest' },
	});
});
