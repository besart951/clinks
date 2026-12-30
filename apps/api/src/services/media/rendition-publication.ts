import type { Db } from '@clinks/db/client';
import { audit } from '../audit.ts';
import { InvalidVideo } from '../ports/media-files.ts';
import { type Upload } from './upload-record.ts';
import { scoped } from './upload-queue.ts';

type Attempt = { row: Upload; lease: string; prefix: string };
export async function publishRendition(db: Db, { row, lease, prefix }: Attempt, duration: number) {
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
			.values({
				id: row.id,
				tenantId: row.tenantId,
				scope: row.scope,
				provider: row.storage === 's3' ? 'ch-s3-hls' : 'ch-postgres-hls',
				providerRef: prefix,
			})
			.execute();
		await tx
			.updateTable('auth.mediaUploads')
			.set({ status: 'ready', leaseId: null, leaseUntil: null, failure: null, updatedAt: new Date() })
			.where('id', '=', row.id)
			.execute();
		await audit(tx, { action: 'media.upload.ready', tenantId: row.tenantId, actorId: null, target: row.id }, null);
	});
}

export async function recordRenditionFailure(db: Db, { row, lease, prefix }: Attempt, error: unknown) {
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

	return !committed;
}
