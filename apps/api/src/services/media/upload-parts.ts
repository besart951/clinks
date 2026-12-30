import { createHash } from 'node:crypto';
import { completeMediaParts, mediaPart } from '@clinks/domain/media-parts';
import type { Tx } from '@clinks/db/scope';
import type { Services } from '../context.ts';
import { ApiError } from '../../errors.ts';
import { bucket } from './stores.ts';
import { received, saveBlock } from './blocks.ts';
import { sourceKey, type Upload, uploadConflict, uploadView } from './upload-record.ts';

type Sources = Pick<Services, 'mediaStorage' | 'mediaPostgres'>;

export async function uploadStatus(stores: Pick<Sources, 'mediaStorage'>, tx: Tx, row: Upload, now: Date) {
	const view = uploadView(row, now);
	if (view.status !== 'uploading') return view;
	const key = sourceKey(row);
	const parts =
		row.storage === 'postgres'
			? await received(tx, row, key)
			: await bucket(stores).received(key, row.multipartId, row.sizeBytes, row.partChecksums);
	return { ...view, receivedParts: parts.map(({ n, checksum }) => ({ n, checksum })) };
}

function writablePart(row: Upload, n: number, now: Date) {
	if (row.status !== 'uploading' || row.expiresAt <= now) throw uploadConflict();
	const part = mediaPart(row.sizeBytes, n);
	if (!part) throw new ApiError(400, 'error.validation');
	return part;
}

export async function authorizePart(
	stores: Pick<Sources, 'mediaStorage'>,
	tx: Tx,
	row: Upload,
	now: Date,
	n: number,
	checksum: string,
) {
	const part = writablePart(row, n, now);
	if (row.partChecksums[n] && row.partChecksums[n] !== checksum) throw new ApiError(409, 'error.media.file_mismatch');
	if (!row.partChecksums[n])
		await tx
			.updateTable('auth.mediaUploads')
			.set({ partChecksums: { ...row.partChecksums, [n]: checksum } })
			.where('id', '=', row.id)
			.execute();
	const url =
		row.storage === 'postgres'
			? null
			: await bucket(stores).signPart(sourceKey(row), row.multipartId, n, part.bytes, checksum);
	return { url };
}

export async function storeBlock(tx: Tx, row: Upload, now: Date, n: number, bytes: Uint8Array) {
	if (row.storage !== 'postgres') throw uploadConflict();
	const part = writablePart(row, n, now);
	if (bytes.length !== part.bytes || row.partChecksums[n] !== createHash('sha256').update(bytes).digest('base64'))
		throw new ApiError(409, 'error.media.file_mismatch');
	await saveBlock(tx, row, sourceKey(row), n, bytes);
}

export async function finishOriginal(stores: Sources, tx: Tx, row: Upload) {
	const key = sourceKey(row);
	if (row.storage === 's3') return bucket(stores).finish(key, row.multipartId, row.sizeBytes, row.partChecksums);
	if (!stores.mediaPostgres || !completeMediaParts(row.sizeBytes, row.partChecksums, await received(tx, row, key)))
		throw uploadConflict();
}
