import type { MemberScope } from '../permissions.ts';
import { type Tx } from '@clinks/db/scope';
import { ApiError } from '../../errors.ts';
import type { DocumentStore } from '../ports/document-stores.ts';

export function objectKey(tenantId: string, documentId: string, id: string) {
	return `${tenantId}/${documentId}/${id}`;
}
export function getVersion(tx: Tx, documentId: string, id: string) {
	return tx
		.selectFrom('documentVersions')
		.selectAll()
		.where('documentId', '=', documentId)
		.where('id', '=', id)
		.executeTakeFirst();
}

export type Location = { storageId: string | null; objectKey: string; objectVersion: string };
export type FileMetadata = { size: number; mimeType: string };

/** Replays within this document are resolved before writing. A remaining collision belongs to another write. */
export async function recordVersion(
	tx: Tx,
	scope: MemberScope,
	documentId: string,
	id: string,
	location: Location,
	metadata: FileMetadata,
) {
	const { objectKey, objectVersion, storageId } = location;
	const { size, mimeType } = metadata;
	const row = await tx
		.insertInto('documentVersions')
		.values({
			tenantId: scope.tenantId,
			authorId: scope.userId,
			documentId,
			id,
			objectKey,
			objectVersion,
			storageId,
			size,
			mimeType,
		})
		.onConflict((conflict) => conflict.column('id').doNothing())
		.returning('id')
		.executeTakeFirst();
	if (!row) throw new ApiError(409, 'error.conflict');
	return 'version:' + id;
}

/** Puts the bytes into the bucket and records the version; returns the document's `dataUrl` reference. */
export async function putVersion(
	tx: Tx,
	{ store, storageId }: { store: Pick<DocumentStore, 'put'>; storageId: string | null },
	scope: MemberScope,
	documentId: string,
	id: string,
	bytes: Uint8Array,
	type: string,
) {
	const key = objectKey(scope.tenantId, documentId, id);
	const objectVersion = await store.put(key, Buffer.from(bytes), type);
	return recordVersion(
		tx,
		scope,
		documentId,
		id,
		{ objectKey: key, objectVersion, storageId },
		{ mimeType: type, size: bytes.length },
	);
}
/** Files need a bucket: CLinks storage (S3_BUCKET) or the tenant's own. */
export function required<T>(store: T | undefined): T {
	if (!store) throw new ApiError(503, 'error.internal');
	return store;
}
