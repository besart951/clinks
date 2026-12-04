import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'kysely';
import { inScope } from '@clinks/db/scope';
import type { Db } from '@clinks/db/client';
import type { MediaScope } from '@clinks/domain/media';
import { uuid } from '../../crypto.ts';
import type { MediaStore } from '../../media-store.ts';
import { maxEncodingAttempts, sourceKey, type Upload } from './uploads.ts';
import { encodeVideo, InvalidVideo } from './encode.ts';
import { audit } from '../audit.ts';

type Area = { workspace: string; area: MediaScope };
function scoped<T>(db: Db, workspace: string, fn: Parameters<typeof inScope<T>>[2]) {
	return inScope(db, { tenantId: workspace, userId: null }, fn);
}
const stale = (now: Date) => sql<boolean>`((status='processing' and lease_until<=${now}) or status='queued')`;
async function claim(db: Db, area: Area, now: Date) {
	return scoped(db, area.workspace, async (tx) => {
		const job = await tx
			.selectFrom('auth.mediaUploads')
			.selectAll()
			.where('scope', '=', area.area)
			.where(stale(now))
			.where(sql<boolean>`media_can(scope,'edit')`)
			.orderBy('createdAt')
			.limit(1)
			.forUpdate()
			.skipLocked()
			.executeTakeFirst();
		if (!job) return;
		if (job.attempts >= maxEncodingAttempts) {
			await tx
				.updateTable('auth.mediaUploads')
				.set({ status: 'failed', failure: 'processing', leaseUntil: null, updatedAt: now })
				.where('id', '=', job.id)
				.execute();
			return;
		}
		const leaseId = uuid();
		const row = await tx
			.updateTable('auth.mediaUploads')
			.set({
				leaseId,
				leaseUntil: new Date(+now + 25 * 60_000),
				status: 'processing',
				attempts: job.attempts + 1,
				updatedAt: now,
			})
			.where('id', '=', job.id)
			.returningAll()
			.executeTakeFirstOrThrow();
		return { row, oldLease: job.leaseId };
	});
}
function rendition(row: Upload, lease: string) {
	return `renditions/${row.tenantId}/${row.scope}/${row.id}/${lease}/`;
}
async function cleanExpired(db: Db, store: MediaStore, area: Area, now: Date) {
	await scoped(db, area.workspace, async (tx) => {
		const row = await tx
			.selectFrom('auth.mediaUploads')
			.selectAll()
			.where('scope', '=', area.area)
			.where(sql<boolean>`media_upload_cleanup_due(media_uploads,${now})`)
			.forUpdate()
			.skipLocked()
			.limit(1)
			.executeTakeFirst();
		if (!row) return;
		if (row.status !== 'ready') await store.abort(sourceKey(row), row.multipartId);
		await store.remove(sourceKey(row));
		if (row.status !== 'ready' && row.leaseId) await store.removeRendition(rendition(row, row.leaseId));
		await tx
			.updateTable('auth.mediaUploads')
			.set({
				status: row.status === 'ready' ? 'ready' : 'expired',
				originalRemoved: true,
				leaseId: null,
				leaseUntil: null,
				updatedAt: now,
			})
			.where('id', '=', row.id)
			.execute();
	});
}
export async function runMediaJobs(db: Db, store: MediaStore, encode = encodeVideo) {
	const areas = await sql<Area>`select * from media_upload_due_scopes()`.execute(db);
	for (const area of areas.rows) {
		// One workspace's failure (storage outage, a row it cannot clean) must not hold up the ones after it.
		try {
			await runArea(db, store, area, encode);
		} catch (error) {
			console.error(JSON.stringify({ event: 'media.worker.area_failed', type: (error as Error)?.name ?? 'Error' }));
		}
	}
}
async function runArea(db: Db, store: MediaStore, area: Area, encode: typeof encodeVideo) {
	await cleanExpired(db, store, area, new Date());
	const claimed = await claim(db, area, new Date());
	if (!claimed) return;
	const { row, oldLease } = claimed,
		lease = row.leaseId!;
	const prefix = rendition(row, lease);
	const folder = await mkdtemp(join(tmpdir(), 'clinks-rendition-'));
	try {
		if (oldLease) await store.removeRendition(rendition(row, oldLease));
		await store.toFile(sourceKey(row), join(folder, 'original'));
		const duration = await encode(folder, row.mime);
		for (const file of await readdir(folder)) {
			if (file === 'original') continue;
			await store.fromFile(
				prefix + file,
				join(folder, file),
				file.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : file.endsWith('.ts') ? 'video/mp2t' : 'image/jpeg',
			);
		}
		await scoped(db, row.tenantId, async (tx) => {
			const current = await tx
				.selectFrom('auth.mediaUploads')
				.select(['leaseId', 'status'])
				.where('id', '=', row.id)
				.forUpdate()
				.executeTakeFirstOrThrow();
			if (current.status !== 'processing' || current.leaseId !== lease) throw Error('Stale media lease');
			await tx
				.insertInto('mediaVersions')
				.values({
					id: row.id,
					tenantId: row.tenantId,
					scope: row.scope,
					assetId: row.assetId,
					title: row.title,
					language: row.language,
					durationSeconds: duration,
				})
				.execute();
			await tx
				.insertInto('auth.mediaSources')
				.values({ id: row.id, tenantId: row.tenantId, scope: row.scope, provider: 'ch-s3-hls', providerRef: prefix })
				.execute();
			await tx
				.updateTable('auth.mediaUploads')
				.set({ status: 'ready', leaseId: null, leaseUntil: null, failure: null, updatedAt: new Date() })
				.where('id', '=', row.id)
				.execute();
			await audit(tx, { action: 'media.upload.ready', tenantId: row.tenantId, actorId: null, target: row.id }, null);
		});
	} catch (error) {
		// Only remove an attempt when the DB confirms its publication did not commit.
		const failed = await scoped(db, row.tenantId, async (tx) =>
			tx
				.updateTable('auth.mediaUploads')
				.set({
					status: 'failed',
					failure: error instanceof InvalidVideo ? 'invalid' : 'processing',
					leaseUntil: null,
					updatedAt: new Date(),
				})
				.where('id', '=', row.id)
				.where('leaseId', '=', lease)
				.where('status', '=', 'processing')
				.returning('id')
				.executeTakeFirst(),
		);
		const committed =
			!failed &&
			(await scoped(db, row.tenantId, (tx) =>
				tx
					.selectFrom('auth.mediaSources')
					.select('id')
					.where('id', '=', row.id)
					.where('providerRef', '=', prefix)
					.executeTakeFirst(),
			));
		if (!committed) await store.removeRendition(prefix);
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
}
