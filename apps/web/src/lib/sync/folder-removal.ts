import type { Folder } from '@clinks/domain/documents';
import { confirmedParent, type RemoveFolder } from '../data/documents/folders.ts';
import type { RepositoryContext } from '../data/record-policy.ts';
import { scopedTransaction, type SyncStore } from './store.ts';

/** PowerSync observes the moves and deletion in the same local transaction.
 * Select the children at commit time, including files added while the dialog was open. */
export function syncedFolderRemoval(store: SyncStore, context: RepositoryContext): RemoveFolder {
	return (folder) =>
		scopedTransaction(store, context, 'documents.write', async (tx, scope) => {
			const key = [folder.id, scope.tenantId];
			const current = await tx.getOptional<Pick<Folder, 'revision' | 'parentId'>>(
				'SELECT revision, parent_id AS parentId FROM folders WHERE id = ? AND tenant_id = ?',
				key,
			);
			scope.check();
			const parentId = confirmedParent(context, scope.tenantId, folder, current);
			const params = [parentId, new Date().toISOString(), ...key];
			await tx.execute(
				'UPDATE documents SET folder_id = ?, updated_at = ?, revision = revision + 1 WHERE folder_id = ? AND tenant_id = ?',
				params,
			);
			await tx.execute(
				'UPDATE folders SET parent_id = ?, updated_at = ?, revision = revision + 1 WHERE parent_id = ? AND tenant_id = ?',
				params,
			);
			await tx.execute('DELETE FROM folders WHERE id = ? AND tenant_id = ?', key);
		});
}
