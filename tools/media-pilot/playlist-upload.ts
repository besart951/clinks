import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { newEditorialDraft } from '@clinks/contracts/media-editorial';
import { uuid } from '../../apps/api/src/crypto.ts';
import { runMediaJobs } from '../../apps/api/src/services/media/worker.ts';
import { fileEncoder } from '../../apps/api/src/adapters/media/rendition.ts';
import { encodeVideo } from '../../apps/api/src/adapters/media/ffmpeg.ts';
import { startApi } from '../../apps/api/test/integration/harness.ts';

// Exercise actual file bytes through the API, Postgres and the encoding worker in an isolated practice.
const api = await startApi(undefined, { mediaPostgres: true });
try {
	const { browser, token } = await api.administrator('test-upload@example.test', 'Upload-Praxis');
	const call = (method: string, path: string, body?: unknown) =>
		browser.call(method, '/media/physio/' + path, { token, body });
	const data = await readFile(new URL('../../apps/web/src/lib/assets/media-player-demo.webm', import.meta.url));
	const id = uuid(),
		entryId = uuid(),
		path = 'editorial/playlist/' + uuid(),
		root = 'uploads/' + id;
	const draft = {
		...newEditorialDraft('Mobilisation'),
		entries: [{ entryId, mediaVersionId: id, pendingTitle: 'Arm heben', repetitions: 2, pauseSeconds: 15 }],
	};
	assert.equal((await call('PUT', path, { revision: 0, draft })).status, 200);
	assert.equal(
		(
			await call('POST', 'uploads', {
				id,
				sizeBytes: data.byteLength,
				title: 'Arm heben',
				mime: 'video/webm',
				language: 'de-CH',
			})
		).status,
		200,
	);
	const part = root + '/parts/1',
		checksum = createHash('sha256').update(data).digest('base64');
	assert.equal((await call('POST', part, { checksum })).body.url, null);
	assert.equal((await call('PUT', part, new Blob([data]))).status, 204);
	assert.equal((await call('POST', root + '/finish')).status, 200);
	assert.equal((await call('POST', path + '/publish', { revision: 1 })).status, 400);
	await runMediaJobs(
		api.media,
		fileEncoder((folder, mime) =>
			encodeVideo(folder, mime, process.env.VIDEO_ENCODER === 'libopenh264' ? 'libopenh264' : 'libx264'),
		),
	);
	assert.equal((await call('GET', root)).body.status, 'ready');
	const released = await call('POST', path + '/publish', { revision: 1 });
	assert.equal(released.status, 200);
	assert.ok(released.body.currentVersionId);
	const entry = released.body.draft.entries[0];
	assert.equal(entry.entryId, entryId);
	assert.notEqual(entry.mediaVersionId, id);
	assert.equal(entry.pendingTitle, undefined);
	assert.equal((await call('POST', path + '/publish', { revision: 1 })).status, 409);
	console.log('Verified playlist upload, encoding and publication', data.byteLength, 'bytes');
} finally {
	await api.stop();
}
