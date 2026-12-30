import type { TableTransaction } from '../../data/database.ts';
import { confirmedParent, type RemoveFolder } from '../../data/documents/folders.ts';
import { repositoryScope, type RepositoryContext } from '../../data/record-policy.ts';
import { appendAudit } from '../../data/repository.ts';

export function demoFolderRemoval(db: TableTransaction, context: RepositoryContext): RemoveFolder {
	return async (folder) => {
		const scope = repositoryScope(context, 'documents.write');
		const { tenantId, actorId } = scope;
		await db.request(() => {
			scope.check();
			const folders = db.table('folders');
			const current = folders.find((row) => row.tenantId === tenantId && row.id === folder.id);
			const parentId = confirmedParent(context, tenantId, folder, current);
			const updatedAt = new Date().toISOString();

			db.replace(
				'documents',
				db.table('documents').map((document) => {
					if (document.tenantId !== tenantId || document.folderId !== folder.id) return document;
					appendAudit(db, {
						tenantId,
						actorId,
						action: 'document.updated',
						target: { kind: 'document', id: document.id, label: document.name },
					});
					return { ...document, folderId: parentId, updatedAt, revision: document.revision + 1 };
				}),
			);
			db.replace(
				'folders',
				folders
					.filter((row) => row !== current)
					.map((row) =>
						row.tenantId === tenantId && row.parentId === folder.id
							? { ...row, parentId, updatedAt, revision: row.revision + 1 }
							: row,
					),
			);
		}, ['documents', 'folders', 'audit']);
	};
}
