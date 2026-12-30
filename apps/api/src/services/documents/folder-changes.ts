import type { Tx } from '@clinks/db/scope';
import { FolderHierarchy } from '@clinks/domain/folders';
import type { FolderId } from '@clinks/domain/ids';
import { sql } from 'kysely';
import { ApiError } from '../../errors.ts';

/** Opposite moves lock different rows, then each references the other's row.
 * Serialize folder changes before those locks. Judge the final tree so a
 * single local transaction may reorder a branch in either direction. */
export async function folderChanges(tx: Tx, tenantId: string, ids: readonly string[]) {
	if (!ids.length) return;
	await sql`select pg_advisory_xact_lock(hashtextextended(${'folder-tree:' + tenantId}, 0))`.execute(tx);
	const touched = new Set(ids.map((id) => id.toLowerCase()));
	return async () => {
		const rows = await tx.selectFrom('folders').select(['id', 'parentId']).where('tenantId', '=', tenantId).execute();
		const folders = rows.map((row) => ({ id: row.id as FolderId, parentId: row.parentId as FolderId | null }));
		const hierarchy = new FolderHierarchy(folders);
		for (const { id, parentId } of folders) {
			if (touched.has(id) && !hierarchy.accepts(id, parentId)) throw new ApiError(409, 'error.conflict');
		}
	};
}
