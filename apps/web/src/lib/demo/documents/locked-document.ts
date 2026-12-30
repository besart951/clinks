import type { Folder, StoredDocument } from '@clinks/domain/documents';
import { newId, type FolderId, type DocumentId, type UserId, type TenantId } from '@clinks/domain/ids';
import { stamp, type TableTransaction } from '../../data/database.ts';

export async function fileHash(bytes: Uint8Array) {
	return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))), (byte) =>
		byte.toString(16).padStart(2, '0'),
	).join('');
}

/** Prepare a locked document and its folder for the caller's transaction. */
export function lockedDocument(
	db: Pick<TableTransaction, 'table'>,
	input: {
		tenantId: TenantId;
		actorId: UserId;
		folderName: string;
		name: string;
		mimeType: string;
		bytes: Uint8Array;
		targets: StoredDocument['targets'];
	},
) {
	const { tenantId, actorId, folderName, name, mimeType, bytes, targets } = input;
	const folders = db.table('folders');
	const existing = folders.find((row) => row.tenantId === tenantId && row.parentId === null && row.name === folderName);
	const folder = existing ?? stamp<Folder>({ id: newId<FolderId>(), tenantId, name: folderName, parentId: null });
	const document = stamp<StoredDocument>({
		id: newId<DocumentId>(),
		tenantId,
		name,
		folderId: folder.id,
		mimeType,
		size: bytes.length,
		dataUrl: `data:${mimeType};base64,${base64(bytes)}`,
		targets,
		uploadedBy: actorId,
		locked: true,
	});
	return { document, rows: { documents: [document], ...(existing ? {} : { folders: [folder] }) } };
}

function base64(bytes: Uint8Array) {
	let binary = '';
	for (let index = 0; index < bytes.length; index += 0x8000)
		binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
	return btoa(binary);
}
