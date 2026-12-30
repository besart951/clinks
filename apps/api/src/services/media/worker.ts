import { sql } from 'kysely';
import { type EncodeVideo } from '../ports/media-files.ts';
import { runCopies } from './copies.ts';
import { selectStore, type MediaBackend } from './stores.ts';
import { sourceKey } from './upload-record.ts';
import { publishRendition, recordRenditionFailure } from './rendition-publication.ts';
import { claim, cleanExpired, rendition, type PendingArea } from './upload-queue.ts';

export async function runMediaJobs(backend: MediaBackend, encode: EncodeVideo) {
	const { db } = backend;
	const areas = await sql<PendingArea>`select * from media_upload_due_scopes()`.execute(db);
	for (const area of areas.rows) {
		// One workspace's failure (storage outage, a row it cannot clean) must not hold up the ones after it.
		try {
			await runArea(backend, area, encode);
		} catch (error) {
			console.error(JSON.stringify({ event: 'media.worker.area_failed', type: (error as Error)?.name ?? 'Error' }));
		}
	}
	await runCopies(backend);
}
async function runArea(backend: MediaBackend, area: PendingArea, encode: EncodeVideo) {
	await cleanExpired(backend, area, new Date());
	const claimed = await claim(backend, area, new Date());
	if (!claimed) return;
	const { row, lease, oldLease } = claimed;
	const store = selectStore(backend, row, row.storage);
	const prefix = rendition(row, lease);

	const attempt = { row, lease, prefix };
	try {
		if (oldLease) await store.removeRendition(rendition(row, oldLease));
		const duration = await encode({ files: store, source: sourceKey(row), prefix, mime: row.mime });
		await publishRendition(backend.db, attempt, duration);
	} catch (error) {
		if (await recordRenditionFailure(backend.db, attempt, error)) await store.removeRendition(prefix);
	}
}
