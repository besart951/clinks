import type { FolderId } from '@clinks/domain/ids';
import type { PartyReader } from '../../data/parties/directory.ts';
import { sessionScope } from '../../data/session-scope.ts';
import type { Workspace } from '../../workspace-context.ts';
import { DocumentActions } from './document-actions.ts';
import { DocumentBrowser } from './document-browser.svelte.ts';
import { DocumentCatalog, documentIndex } from './document-catalog.ts';
import { DocumentDownloads } from './document-downloads.ts';
import { DocumentPreferences } from './document-preferences.svelte.ts';
import { FolderActions } from './folder-actions.ts';
import { OfflineFolders } from './offline-folders.ts';
import { UploadList } from './upload-list.svelte.ts';

type DocumentsContext = PartyReader &
	Pick<Workspace, 'changes' | 'run' | 't'> & {
		readonly api: Pick<Workspace['api'], 'documents' | 'folders'>;
		readonly documentFiles: Pick<
			Workspace['documentFiles'],
			'blob' | 'forgetRemoved' | 'preview' | 'refreshOffline' | 'rememberRemoved' | 'save' | 'usage'
		>;
		readonly platform: Pick<Workspace['platform'], 'files' | 'preferences'>;
		readonly session: Pick<Workspace['session'], 'tenantId' | 'user'>;
		readonly sync: Pick<NonNullable<Workspace['sync']>, 'transfers'> | null;
	};

/** Compose the document screen once per session. Commands only see their own ports. */
export class DocumentsModel {
	readonly preferences: DocumentPreferences;
	readonly catalog: DocumentCatalog;
	readonly browser: DocumentBrowser;
	readonly actions: DocumentActions;
	readonly folders: FolderActions;
	readonly offline: OfflineFolders;
	readonly uploads: UploadList;
	readonly downloads: DocumentDownloads;
	readonly #empty = documentIndex([], [], []);
	get data() {
		return this.catalog.resource.data ?? this.#empty;
	}

	constructor(workspace: DocumentsContext) {
		const scope = sessionScope(workspace);
		this.preferences = new DocumentPreferences(workspace.platform.preferences, scope.tenantId, scope.active);
		this.offline = new OfflineFolders(workspace, this.preferences);
		this.catalog = new DocumentCatalog(workspace, (data) => this.offline.refresh(data));
		this.browser = new DocumentBrowser(
			() => this.data,
			this.preferences,
			() => workspace.t('ui.ws.documents.all_files'),
		);
		this.actions = new DocumentActions(workspace);
		this.folders = new FolderActions(workspace, this.browser);
		this.uploads = new UploadList(workspace);
		this.downloads = new DocumentDownloads(workspace);
	}

	/** Moves a dragged file or folder (by id) into a folder of the tree. */
	async dropInto(item: { kind: 'document' | 'folder'; id: string }, parentId: FolderId | null) {
		if (item.kind === 'folder') {
			const folder = this.data.folders.find((candidate) => candidate.id === item.id);
			if (folder) await this.folders.move(folder, parentId);
			return;
		}
		const document = this.data.documents.find((candidate) => candidate.id === item.id);
		if (document && document.folderId !== parentId) await this.actions.moveAll([document], parentId);
	}

	async upload(files: FileList | File[] | null) {
		if (!files?.length) return;
		await this.uploads.add(files, this.browser.folderId, this.data.documents, this.catalog.capacity.data ?? undefined);
	}
}
