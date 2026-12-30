import { documentMimeType, maxDocumentBytes } from '@clinks/contracts/documents';
import type { Tx } from '@clinks/db/scope';
import { documentProblem } from '@clinks/domain/documents';
import { ApiError } from '../../errors.ts';
import type { MemberScope } from '../permissions.ts';
import type { DocumentStores } from '../ports/document-stores.ts';
import { checkCapacity } from './capacity.ts';
import { type FileMetadata, getVersion, objectKey, putVersion, recordVersion, required } from './versions.ts';

export type UploadSource =
	| { kind: 'direct'; expected?: FileMetadata }
	| { kind: 'content'; bytes: Buffer; mimeType: string; inline?: { dataUrl: string; previousSize: number } }
	| { kind: 'restore'; from: string };

type UploadTarget = { documentId: string; id: string; name: string };

export function validateDocument(name: string, mime: string, size: number, prefix?: Uint8Array) {
	if (size > maxDocumentBytes) throw new ApiError(400, 'error.ws.file_too_large');
	const problem = documentProblem(name, mime, size, prefix);
	if (problem) throw new ApiError(400, problem);
}

function metadata(size: number | undefined, type: string | undefined): FileMetadata {
	const mime = documentMimeType.safeParse(type);
	if (size === undefined || size > maxDocumentBytes || !mime.success) throw new ApiError(400, 'error.validation');
	return { size, mimeType: mime.data };
}

/** Validate before retaining any bytes, even when development storage keeps the data URL in SQL. */
export async function saveUpload(
	tx: Tx,
	stores: Pick<DocumentStores, 'active'>,
	scope: MemberScope,
	target: UploadTarget,
	source: UploadSource,
) {
	const { documentId, id, name } = target;
	if (source.kind === 'restore') {
		const saved = await getVersion(tx, documentId, source.from);
		if (!saved) throw new ApiError(404, 'error.ws.not_found');
		const fields = metadata(saved.size, saved.mimeType);
		const dataUrl = await recordVersion(tx, scope, documentId, id, saved, fields);
		return { dataUrl, ...fields };
	}
	const active = await stores.active(tx, scope.tenantId);
	if (source.kind === 'content') {
		const { bytes, mimeType } = source;
		validateDocument(name, mimeType, bytes.length, bytes);
		const fields = metadata(bytes.length, mimeType);
		// The row's previous inline bytes disappear even when the new version moves to an object store.
		await checkCapacity(tx, scope.tenantId, fields.size - (source.inline?.previousSize ?? 0));
		if (!active.store && source.inline) return { dataUrl: source.inline.dataUrl, ...fields };
		const dataUrl = await putVersion(
			tx,
			{ store: required(active.store), storageId: active.storageId },
			scope,
			documentId,
			id,
			bytes,
			mimeType,
		);
		return { dataUrl, ...fields };
	}
	return acceptDirectUpload(tx, scope, target, active, source.expected);
}

async function acceptDirectUpload(
	tx: Tx,
	scope: MemberScope,
	target: UploadTarget,
	active: Awaited<ReturnType<DocumentStores['active']>>,
	expected?: FileMetadata,
) {
	const { documentId, id, name } = target;
	const store = required(active.store);
	const key = objectKey(scope.tenantId, documentId, id);
	const head = await store.inspect(key);
	const fields = metadata(head.size, head.mimeType);
	if (expected && (fields.size !== expected.size || fields.mimeType !== expected.mimeType))
		throw new ApiError(400, 'error.validation');
	if (!fields.size) throw new ApiError(400, 'error.ws.document_empty');
	validateDocument(name, fields.mimeType, fields.size, await store.prefix(key, head.objectVersion));
	await checkCapacity(tx, scope.tenantId, fields.size);
	const dataUrl = await recordVersion(
		tx,
		scope,
		documentId,
		id,
		{ objectKey: key, objectVersion: head.objectVersion, storageId: active.storageId },
		fields,
	);
	return { dataUrl, ...fields };
}
