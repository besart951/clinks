import type { Tx } from '@clinks/db/scope';
import { ApiError } from '../../errors.ts';
import { getVersion } from './versions.ts';

export async function restoreTrash(tx: Tx, tenantId: string, id: string) {
	const row = await tx.selectFrom('documentTrash').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
	if (!row) throw new ApiError(404, 'error.ws.not_found');
	const source = await getVersion(tx, id, row.versionId);
	if (!source) throw new ApiError(404, 'error.ws.not_found');
	const folder = row.folderId
		? await tx.selectFrom('folders').select('id').where('id', '=', row.folderId).executeTakeFirst()
		: null;
	// Removed links may no longer be permitted. Never recreate a share or a link to another record.
	await tx
		.insertInto('documents')
		.values({
			id,
			tenantId,
			name: row.name,
			folderId: folder?.id ?? null,
			uploadedBy: row.uploadedBy,
			targets: '[]',
			size: source.size,
			mimeType: source.mimeType,
			dataUrl: 'version:' + source.id,
		})
		.execute();
}
