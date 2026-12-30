import type { Folder, StoredDocument } from '@clinks/domain/documents';
import type { Workspace } from '../../workspace-context.ts';
import { sessionScope, type ScopedSource } from '../../data/session-scope.ts';
import type { DocumentsData } from './document-catalog.ts';
import type { DocumentPreferences } from './document-preferences.svelte.ts';

type OfflineSource = ScopedSource &
	Pick<Workspace, 'run'> & {
		readonly documentFiles: Pick<Workspace['documentFiles'], 'refreshOffline'>;
	};

/** Follow each change of the selected folders, including new versions below a subfolder. */
export class OfflineFolders {
	readonly #scope: ReturnType<typeof sessionScope>;
	constructor(
		private readonly source: OfflineSource,
		private readonly preferences: Pick<DocumentPreferences, 'offline' | 'toggleOffline'>,
	) {
		this.#scope = sessionScope(source);
	}
	kept(document: StoredDocument, data: DocumentsData) {
		if (!this.preferences.offline.length || !document.folderId) return false;
		return data.tree.path(document.folderId).some((folder) => this.preferences.offline.includes(folder.id));
	}
	refresh(data: DocumentsData) {
		const kept = data.documents.filter((document) => this.kept(document, data));
		return this.source.documentFiles.refreshOffline(kept, this.#scope.active);
	}
	async toggle(folder: Folder, data: DocumentsData) {
		if (!this.#scope.active()) return;
		const on = this.preferences.toggleOffline(folder);
		await this.source.run(() => this.refresh(data), {
			success: on ? 'ui.ws.documents.offline_on' : 'ui.ws.documents.offline_off',
			successParams: { name: folder.name },
		});
	}
}
