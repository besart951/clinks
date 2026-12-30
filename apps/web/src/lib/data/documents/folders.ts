import type { Repository } from '@clinks/contracts/repository';
import type { Folder } from '@clinks/domain/documents';
import type { TenantId } from '@clinks/domain/ids';
import { revisionConflict, type RepositoryContext } from '../record-policy.ts';

export type RemoveFolder = (folder: Folder) => Promise<void>;

/** Deleting an occupied folder is always a checked, single local transaction. */
export function folderDirectory(repository: Repository<Folder>, dissolve: RemoveFolder) {
	return {
		get: repository.get.bind(repository),
		list: repository.list.bind(repository),
		create: repository.create.bind(repository),
		update: repository.update.bind(repository),
		dissolve,
	};
}

export function confirmedParent(
	context: Pick<RepositoryContext, 'localize'>,
	tenantId: TenantId,
	expected: Folder,
	current: Pick<Folder, 'revision' | 'parentId'> | null | undefined,
) {
	if (
		tenantId !== expected.tenantId ||
		!current ||
		current.revision !== expected.revision ||
		current.parentId !== expected.parentId ||
		current.parentId === expected.id
	)
		throw revisionConflict(context);
	return current.parentId;
}
