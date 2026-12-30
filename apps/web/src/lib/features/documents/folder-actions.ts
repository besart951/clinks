import type { Folder } from '@clinks/domain/documents';
import type { FolderId } from '@clinks/domain/ids';
import { sessionScope, type ScopedSource } from '../../data/session-scope.ts';
import type { Workspace } from '../../workspace-context.ts';
import type { DocumentBrowser } from './document-browser.svelte.ts';

type FolderSource = ScopedSource &
	Pick<Workspace, 'run'> & {
		readonly api: {
			readonly folders: Pick<Workspace['api']['folders'], 'create' | 'update' | 'dissolve'>;
		};
	};
type FolderView = Pick<DocumentBrowser, 'expanded' | 'folderId' | 'canMoveFolder'>;

export class FolderActions {
	readonly #scope: ReturnType<typeof sessionScope>;
	constructor(
		private readonly source: FolderSource,
		private readonly view: FolderView,
	) {
		this.#scope = sessionScope(source);
	}
	async create(name: string, parentId: FolderId | null) {
		const result = await this.source.run(
			() => {
				this.#scope.check();
				return this.source.api.folders.create({ name: name.trim(), parentId });
			},
			{ success: 'ui.ws.documents.folder_created' },
		);
		if (result && this.#scope.active() && parentId) this.view.expanded.add(parentId);
		return result;
	}
	rename(folder: Folder, name: string) {
		return this.source.run(() => {
			this.#scope.check();
			return this.source.api.folders.update(folder.id, folder.revision, { name: name.trim() });
		});
	}
	async move(folder: Folder, parentId: FolderId | null) {
		if (!this.view.canMoveFolder(folder, parentId)) return;
		const result = await this.source.run(
			() => {
				this.#scope.check();
				return this.source.api.folders.update(folder.id, folder.revision, { parentId });
			},
			{ success: 'ui.ws.documents.folder_moved', successParams: { name: folder.name } },
		);
		if (result && this.#scope.active() && parentId) this.view.expanded.add(parentId);
	}
	/** Preserve files and subfolders by lifting the direct children one level. */
	async remove(folder: Folder) {
		const result = await this.source.run(
			async () => {
				this.#scope.check();
				await this.source.api.folders.dissolve(folder);
				this.#scope.check();
			},
			{ success: 'ui.ws.documents.folder_deleted', successParams: { name: folder.name } },
		);
		if (result !== null && this.view.folderId === folder.id) this.view.folderId = folder.parentId;
	}
}
