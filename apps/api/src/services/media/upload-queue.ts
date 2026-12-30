import { sql } from 'kysely';
import { inScope } from '@clinks/db/scope';
import type { Db } from '@clinks/db/client';
import type { MediaScope } from '@clinks/domain/media';
import { uuid } from '../../crypto.ts';
import { selectStore, type MediaBackend } from './stores.ts';
import { removeOriginal } from './blocks.ts';
import { maxEncodingAttempts, sourceKey, type Upload } from './upload-record.ts';

export type PendingArea = { workspace: string; area: MediaScope };
export function scoped<T>(db: Db, workspace: string, fn: Parameters<typeof inScope<T>>[2]) {
	return inScope(db, { tenantId: workspace, userId: null }, fn);
}
const configured = (backend: MediaBackend) =>
	sql<boolean>`((storage='s3' and ${!!backend.mediaStorage}) or (storage='postgres' and ${!!backend.mediaPostgres}))`;
const stale = (now: Date) => sql<boolean>`((status='processing' and lease_until<=${now}) or status='queued')`;
export async function claim(backend: MediaBackend, area: PendingArea, now: Date) {
	const { db } = backend;
	return scoped(db, area.workspace, async (tx) => {
		const job = await tx
			.selectFrom('auth.mediaUploads')
			.selectAll()
			.where('scope', '=', area.area)
			.where(stale(now))
			.where(configured(backend))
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
		return { row, lease: leaseId, oldLease: job.leaseId };
	});
}
export function rendition(row: Upload, lease: string) {
	return `renditions/${row.tenantId}/${row.scope}/${row.id}/${lease}/`;
}
export async function cleanExpired(backend: MediaBackend, area: PendingArea, now: Date) {
	const { db } = backend;
	await scoped(db, area.workspace, async (tx) => {
		const row = await tx
			.selectFrom('auth.mediaUploads')
			.selectAll()
			.where('scope', '=', area.area)
			.where(configured(backend))
			.where(sql<boolean>`media_upload_cleanup_due(media_uploads,${now})`)
			.forUpdate()
			.skipLocked()
			.limit(1)
			.executeTakeFirst();
		if (!row) return;
		const store = selectStore(backend, row, row.storage);
		if (row.status !== 'ready' && row.storage === 's3')
			await backend.mediaStorage!.abort(sourceKey(row), row.multipartId);
		if (row.storage === 'postgres') await removeOriginal(tx, row, sourceKey(row));
		else await store.remove(sourceKey(row));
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
