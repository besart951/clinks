import { z } from 'zod';
import type { Tx } from '@clinks/db/scope';
import { ApiError } from '../../errors.ts';
import type { MemberScope } from '../permissions.ts';
import type { DocumentStores } from '../ports/document-stores.ts';
import { saveUpload } from './uploads.ts';
import { getVersion, type FileMetadata } from './versions.ts';

type Content = FileMetadata & { name: string; dataUrl: string };
type Previous = { dataUrl?: unknown; size?: unknown } | null;
const versionId = z.uuid();

function decodeContent({ dataUrl, mimeType, size }: Content) {
	const match = /^data:([^,;]*)(?:;[^,]*)?;base64,([A-Za-z0-9+/]*={0,2})$/u.exec(dataUrl);
	if (!match || (match[1] && match[1].toLowerCase() !== mimeType.toLowerCase()))
		throw new ApiError(400, 'error.validation');
	const bytes = Buffer.from(match[2], 'base64');
	if (bytes.length !== size) throw new ApiError(400, 'error.validation');
	return bytes;
}

/** An offline device can repeat an initial upload after someone has already replaced it. */
async function currentVersion(tx: Tx, documentId: string, dataUrl: string) {
	const current = await getVersion(tx, documentId, dataUrl.slice(8));
	if (!current) throw new ApiError(409, 'error.conflict');
	return { dataUrl, size: current.size, mimeType: current.mimeType };
}

async function reference(
	tx: Tx,
	stores: Pick<DocumentStores, 'active'>,
	scope: MemberScope,
	documentId: string,
	content: Content,
	previous: Previous,
) {
	const { dataUrl, name, mimeType, size } = content;
	const id = versionId.safeParse(dataUrl.slice(8));
	if (!id.success) throw new ApiError(400, 'error.validation');
	const saved = await getVersion(tx, documentId, id.data);
	if (!saved && !previous && id.data === documentId) {
		return saveUpload(
			tx,
			stores,
			scope,
			{ documentId, id: documentId, name },
			{ kind: 'direct', expected: { size, mimeType } },
		);
	}
	if (!saved) throw new ApiError(400, 'error.validation');
	if (previous && previous.dataUrl !== dataUrl) {
		if (id.data !== documentId || typeof previous.dataUrl !== 'string' || !previous.dataUrl.startsWith('version:'))
			throw new ApiError(400, 'error.validation');
		return currentVersion(tx, documentId, previous.dataUrl);
	}
	if (saved.size !== size || saved.mimeType !== mimeType) throw new ApiError(400, 'error.validation');
	return { dataUrl };
}

/** Both initial upload paths use the document id as the durable operation id. */
export async function storeDocument(
	tx: Tx,
	stores: Pick<DocumentStores, 'active'>,
	scope: MemberScope,
	documentId: string,
	content: Content,
	previous: Previous,
) {
	const { dataUrl, name, mimeType } = content;
	if (dataUrl.startsWith('version:')) return reference(tx, stores, scope, documentId, content, previous);
	const bytes = decodeContent(content);
	if (typeof previous?.dataUrl === 'string' && previous.dataUrl.startsWith('version:')) {
		return currentVersion(tx, documentId, previous.dataUrl);
	}
	const previousSize = typeof previous?.size === 'number' ? previous.size : 0;
	return saveUpload(
		tx,
		stores,
		scope,
		{ documentId, id: documentId, name },
		{ kind: 'content', mimeType, bytes, inline: { dataUrl, previousSize } },
	);
}
