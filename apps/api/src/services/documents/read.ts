import { type Tx } from '@clinks/db/scope';
import { ApiError } from '../../errors.ts';
import type { Services } from '../context.ts';
import { getVersion, required } from './versions.ts';
/** Where a stored document can be fetched: a signed URL for its current version, or its inline data URL. */
export async function documentUrl(tx: Tx, services: Pick<Services, 'stores'>, documentId: string): Promise<string> {
	const doc = await tx.selectFrom('documents').select('dataUrl').where('id', '=', documentId).executeTakeFirst();
	if (!doc) throw new ApiError(404, 'error.ws.not_found');
	const ref = String(doc.dataUrl);
	if (!ref.startsWith('version:')) return ref;
	const row = await getVersion(tx, documentId, ref.slice(8));
	if (!row) throw new ApiError(404, 'error.ws.not_found');
	return required(await services.stores.of(tx, row.storageId)).download(row.objectKey, row.objectVersion);
}

/** Where a document's bytes can be read without keeping a Postgres transaction open during DNS/S3 I/O. */
export async function documentByteSource(
	tx: Tx,
	services: Pick<Services, 'stores'>,
	documentId: string,
): Promise<{ read: () => Promise<Uint8Array>; mimeType: string } | null> {
	const doc = await tx
		.selectFrom('documents')
		.select(['dataUrl', 'mimeType'])
		.where('id', '=', documentId)
		.executeTakeFirst();
	if (!doc) return null;
	const ref = String(doc.dataUrl);
	const mimeType = String(doc.mimeType);
	if (ref.startsWith('data:')) {
		const bytes = new Uint8Array(Buffer.from(ref.slice(ref.indexOf(',') + 1), 'base64'));
		return { mimeType, read: async () => bytes };
	}
	if (!ref.startsWith('version:')) return null;
	const row = await getVersion(tx, documentId, ref.slice(8));
	if (!row) return null;
	const storageRow =
		row.storageId === null
			? null
			: await tx.selectFrom('auth.storageConfigs').selectAll().where('id', '=', row.storageId).executeTakeFirst();
	if (row.storageId !== null && !storageRow) return null;
	return {
		mimeType,
		read: async () => {
			const store = required(storageRow ? await services.stores.open(storageRow) : services.stores.platform);
			return store.read(row.objectKey, row.objectVersion);
		},
	};
}
