import { FolderHierarchy } from '@clinks/domain/folders';
import type { TableReader } from '../../data/database.ts';
import type { RequestContext } from '../../data/repository.ts';
import { mockError } from '../repository.ts';
import type { DemoRuleMap } from '../rules.ts';

export function documentRules(db: TableReader, context: RequestContext) {
	const folders = () => db.table('folders').filter((row) => row.tenantId === context.tenantId());
	const conflict = () => mockError(context, 'conflict', 'error.conflict');
	return {
		folders: {
			check(_before, folder) {
				if (!new FolderHierarchy(folders()).accepts(folder.id, folder.parentId)) throw conflict();
			},
		},
		documents: {
			label: (row) => row.name,
			check(_before, file) {
				if (file.folderId !== null && !folders().some((folder) => folder.id === file.folderId)) throw conflict();
			},
		},
	} satisfies DemoRuleMap;
}
