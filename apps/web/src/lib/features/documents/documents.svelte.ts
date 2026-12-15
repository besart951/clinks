import type { FolderId } from '@clinks/domain/ids';
import { documentPreferencePrefix, tenantScopedKeys } from './preferences.ts';
import type { Folder, StoredDocument } from '@clinks/domain/documents';
import { loadPartyViews, partyTableNames, type PartyView } from '../../data/parties.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';
import type { CommittedVersion, DocumentVersion } from '../../data/document-files.ts';
import { ConfirmedVersions } from './confirmed-versions.ts';
import { UploadList } from './upload-list.svelte.ts';
import { canMoveFolder, folderPath, folderUsage } from '@clinks/domain/folders';
import { SvelteSet } from 'svelte/reactivity';
import type { DocumentId } from '@clinks/domain/ids';
import {
	defaultSort,
	nextSort,
	remember,
	sortDocuments,
	type DocumentSort,
	type DocumentSortKey,
} from './document-sort.ts';
import { zipFiles } from '../export/zip.ts';
import { excerpt } from '@clinks/domain/search-text';

/** A view across all folders: the files opened last on this device, or those attached to a contact. */
export type DocumentShortcut = 'recent' | 'linked';
/** Narrows the files shown to one kind. */
export const documentKinds = ['all', 'pdf', 'image', 'other'] as const;
export type DocumentKind = (typeof documentKinds)[number];

function kindOf(document: StoredDocument): Exclude<DocumentKind, 'all'> {
	if (document.mimeType === 'application/pdf') return 'pdf';
	return document.mimeType.startsWith('image/') ? 'image' : 'other';
}

/** How the files show: rows with columns, or tiles with a picture. */
export type DocumentView = 'table' | 'cards';

const prefix = documentPreferencePrefix;

export interface DocumentsData {
	folders: Folder[];
	documents: StoredDocument[];
	contacts: PartyView[];
}

/** Folder tree and files: upload, preview, rename, move and link to contacts. */
export class DocumentsModel {
	readonly resource: Resource<DocumentsData>;
	folderId = $state<FolderId | null>(null);
	/** Set while a view across folders is open instead of a folder. */
	shortcut = $state<DocumentShortcut | null>(null);
	kind = $state<DocumentKind>('all');
	search = $state('');
	readonly uploads: UploadList;
	readonly #versions = new ConfirmedVersions();
	readonly capacity: Resource<{ used: number; limit: number } | undefined>;
	get uploading() {
		return this.uploads.busy;
	}
	/** Open branches of the folder tree. */
	readonly expanded = new SvelteSet<FolderId>();
	/** Kept on the device, like other view settings: order, view, pinned folders and recently opened files. */
	sort = $state<DocumentSort>(defaultSort);
	view = $state<DocumentView>('table');
	pinned = $state<FolderId[]>([]);
	/** Folders whose files are kept on this device, with their subfolders. */
	offline = $state<FolderId[]>([]);
	recent = $state<DocumentId[]>([]);
	/** Files and bytes per folder (with its subfolders), outside any folder, and in total. */
	readonly usage: ReturnType<typeof folderUsage>;
	#workspace: Workspace;
	readonly #pictures = new Map<string, Promise<string>>();

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
		this.uploads = new UploadList(workspace);
		// The offline list must not wait for the network. Only document changes affect usage.
		this.capacity = new Resource(workspace.db, ['documents'], async () => workspace.documentFiles.usage());
		const preferences = workspace.platform.preferences;
		this.sort = preferences.read(`${prefix}sort`, defaultSort);
		this.view = preferences.read<DocumentView>(`${prefix}view`, 'table');
		this.pinned = preferences.read<FolderId[]>(this.#tenantKey('pinned'), []);
		this.offline = preferences.read<FolderId[]>(this.#tenantKey('offline'), []);
		this.recent = preferences.read<DocumentId[]>(this.#tenantKey('recent'), []);
		this.resource = new Resource(workspace.db, ['folders', 'documents', ...partyTableNames], async () => {
			const [folders, documents, contacts] = await Promise.all([
				workspace.api.folders.list(),
				workspace.api.documents.list(),
				workspace.session.can('contacts.read') ? loadPartyViews(workspace) : Promise.resolve([]),
			]);
			// The files of offline folders follow each change: new ones are kept, old versions dropped.
			void this.#keepOffline(folders, documents);
			return { folders, documents: this.#versions.apply(documents), contacts };
		});
		this.usage = $derived(folderUsage(this.resource.data?.folders ?? [], this.resource.data?.documents ?? []));
	}

	readonly versionCommitted = (doc: StoredDocument, next: CommittedVersion, previous: readonly DocumentVersion[]) => {
		this.#versions.confirm(doc, next, previous);
		return this.resource.reload(true);
	};

	get folders(): Folder[] {
		return [...(this.resource.data?.folders ?? [])].sort((left, right) => left.name.localeCompare(right.name, 'de'));
	}

	get path(): Folder[] {
		return folderPath(this.folders, this.folderId);
	}

	get children(): Folder[] {
		return this.childrenOf(this.folderId);
	}

	childrenOf(parentId: FolderId | null): Folder[] {
		return this.folders.filter((folder) => folder.parentId === parentId);
	}

	get linkedFiles(): StoredDocument[] {
		return (this.resource.data?.documents ?? []).filter((document) =>
			document.targets.some((target) => target.kind === 'party'),
		);
	}

	/** Opens a view across all folders. */
	show(shortcut: DocumentShortcut) {
		this.shortcut = shortcut;
		this.folderId = null;
		this.search = '';
	}

	/** Opens a folder and unfolds the tree down to it. */
	open(folderId: FolderId | null) {
		this.shortcut = null;
		this.folderId = folderId;
		this.search = '';
		for (const folder of folderPath(this.folders, folderId)) this.expanded.add(folder.id);
	}

	toggle(folderId: FolderId) {
		if (this.expanded.has(folderId)) this.expanded.delete(folderId);
		else this.expanded.add(folderId);
	}

	canMoveFolder(folder: Folder, parentId: FolderId | null) {
		return canMoveFolder(this.folders, folder.id, parentId);
	}

	async moveFolder(folder: Folder, parentId: FolderId | null) {
		if (!this.canMoveFolder(folder, parentId)) return;
		const result = await this.#workspace.run(
			() => this.#workspace.api.folders.update(folder.id, folder.revision, { parentId }),
			{ success: 'ui.ws.documents.folder_moved', successParams: { name: folder.name } },
		);
		if (result !== null && parentId) this.expanded.add(parentId);
	}

	/** Moves a dragged file or folder (by id) into a folder of the tree. */
	async dropInto(item: { kind: 'document' | 'folder'; id: string }, parentId: FolderId | null) {
		if (item.kind === 'folder') {
			const folder = this.folders.find((candidate) => candidate.id === item.id);
			if (folder) await this.moveFolder(folder, parentId);
			return;
		}
		const document = this.resource.data?.documents.find((candidate) => candidate.id === item.id);
		if (document && document.folderId !== parentId) await this.move(document, parentId);
	}

	get files(): StoredDocument[] {
		const query = this.search.trim().toLowerCase();
		const all = this.resource.data?.documents ?? [];
		const found = query
			? all.filter(
					(document) =>
						document.name.toLowerCase().includes(query) || !!document.searchText?.toLowerCase().includes(query),
				)
			: this.shortcut === 'linked'
				? this.linkedFiles
				: this.shortcut === 'recent'
					? this.recentFiles
					: all.filter((document) => document.folderId === this.folderId);
		const shown = this.kind === 'all' ? found : found.filter((document) => kindOf(document) === this.kind);
		// Recently opened files keep their order: newest first.
		return this.shortcut === 'recent' && !query ? shown : sortDocuments(shown, this.sort);
	}

	/** The folders shown as tiles: those of the open folder, none in a search or a view across folders. */
	get tiles(): Folder[] {
		return this.search || this.shortcut ? [] : this.children;
	}

	/** Where the search found a file by its text (not its name): the words around the match. */
	excerptOf(document: StoredDocument): string | null {
		const query = this.search.trim();
		if (!query || !document.searchText || document.name.toLowerCase().includes(query.toLowerCase())) return null;
		return excerpt(document.searchText, query);
	}

	setSort(key: DocumentSortKey) {
		this.sort = nextSort(this.sort, key);
		this.#workspace.platform.preferences.write(`${prefix}sort`, $state.snapshot(this.sort));
	}

	setView(view: DocumentView) {
		this.view = view;
		this.#workspace.platform.preferences.write(`${prefix}view`, $state.snapshot(view));
	}

	get pinnedFolders(): Folder[] {
		return this.pinned.flatMap((id) => this.folders.filter((folder) => folder.id === id));
	}

	isPinned(folder: Folder) {
		return this.pinned.includes(folder.id);
	}

	togglePin(folder: Folder) {
		this.pinned = this.isPinned(folder) ? this.pinned.filter((id) => id !== folder.id) : [...this.pinned, folder.id];
		this.#keep('pinned', this.pinned);
	}

	isOffline(folder: Folder) {
		return this.offline.includes(folder.id);
	}

	/** Whether a file is kept on the device: it lies in an offline folder or below one. */
	kept(document: StoredDocument): boolean {
		if (this.offline.length === 0 || document.folderId === null) return false;
		return folderPath(this.folders, document.folderId).some((folder) => this.offline.includes(folder.id));
	}

	async toggleOffline(folder: Folder) {
		const on = !this.isOffline(folder);
		this.offline = on ? [...this.offline, folder.id] : this.offline.filter((id) => id !== folder.id);
		this.#keep('offline', this.offline);
		const data = this.resource.data;
		if (!data) return;
		await this.#workspace.run(() => this.#keepOffline(data.folders, data.documents), {
			success: on ? 'ui.ws.documents.offline_on' : 'ui.ws.documents.offline_off',
			successParams: { name: folder.name },
		});
	}

	async #keepOffline(folders: Folder[], documents: StoredDocument[]) {
		const files = this.#workspace.documentFiles;
		const kept = documents.filter(
			(document) =>
				document.folderId !== null &&
				folderPath(folders, document.folderId).some((folder) => this.offline.includes(folder.id)),
		);
		for (const document of kept) await files.keep(document).catch(() => undefined);
		await files.prune(kept).catch(() => undefined);
	}

	/** The files opened last on this device that still exist, newest first. */
	get recentFiles(): StoredDocument[] {
		const documents = this.resource.data?.documents ?? [];
		return this.recent.flatMap((id) => documents.filter((document) => document.id === id));
	}

	opened(document: StoredDocument) {
		this.recent = remember(this.recent, document.id);
		this.#keep('recent', this.recent);
	}

	/** One file downloads as it is; several as one ZIP archive named after the folder. */
	async download(documents: StoredDocument[]) {
		const files = this.#workspace.documentFiles;
		if (documents.length === 1) return this.#workspace.run(() => files.save(documents[0]));
		return this.#workspace.run(async () => {
			const entries = await Promise.all(
				documents.map(async (document) => ({
					name: document.name,
					bytes: new Uint8Array(await (await files.blob(document)).arrayBuffer()),
					modified: new Date(document.createdAt),
				})),
			);
			const name = this.path.at(-1)?.name ?? this.#workspace.t('ui.ws.documents.all_files');
			this.#workspace.platform.files.save(new Blob([zipFiles(entries)], { type: 'application/zip' }), `${name}.zip`);
		});
	}

	/** A picture of the file for tiles and the preview pane, loaded once per version. */
	picture(document: StoredDocument): Promise<string> {
		const key = document.dataUrl.startsWith('version:') ? document.dataUrl : `${document.id}:${document.revision}`;
		let picture = this.#pictures.get(key);
		if (!picture) {
			picture = document.dataUrl.startsWith('data:')
				? Promise.resolve(document.dataUrl)
				: this.#workspace.documentFiles.preview(document).then((preview) => preview.dataUrl);
			picture = picture.catch((error: unknown) => {
				this.#pictures.delete(key);
				throw error;
			});
			this.#pictures.set(key, picture);
		}
		return picture;
	}

	#tenantKey(key: (typeof tenantScopedKeys)[number]) {
		const tenantId = this.#workspace.session.tenantId;
		return tenantId ? `${prefix}${tenantId}.${key}` : `${prefix}${key}`;
	}

	#keep(key: (typeof tenantScopedKeys)[number], value: unknown) {
		this.#workspace.platform.preferences.write(this.#tenantKey(key), $state.snapshot(value));
	}

	async upload(files: FileList | File[] | null) {
		if (!files?.length) return;
		const data = this.resource.data;
		await this.uploads.add(files, this.folderId, data?.documents ?? [], this.capacity.data ?? undefined);
	}

	async createFolder(name: string, parentId: FolderId | null = this.folderId) {
		const result = await this.#workspace.run(
			() => this.#workspace.api.folders.create({ name: name.trim(), parentId }),
			{ success: 'ui.ws.documents.folder_created' },
		);
		if (result !== null && parentId) this.expanded.add(parentId);
		return result;
	}

	async renameFolder(folder: Folder, name: string) {
		return this.#workspace.run(() =>
			this.#workspace.api.folders.update(folder.id, folder.revision, { name: name.trim() }),
		);
	}

	async deleteFolder(folder: Folder) {
		const api = this.#workspace.api;
		const contained = (this.resource.data?.documents ?? []).filter((document) => document.folderId === folder.id);
		const result = await this.#workspace.run(
			async () => {
				// Files and subfolders move up one level, so deleting a folder never loses anything.
				for (const document of contained)
					await api.documents.update(document.id, document.revision, { folderId: folder.parentId });
				for (const child of this.childrenOf(folder.id))
					await api.folders.update(child.id, child.revision, { parentId: folder.parentId });
				await api.folders.remove(folder.id);
			},
			{ success: 'ui.ws.documents.folder_deleted', successParams: { name: folder.name } },
		);
		if (result !== null && this.folderId === folder.id) this.folderId = folder.parentId;
	}

	async rename(document: StoredDocument, name: string) {
		return this.#workspace.run(
			() => this.#workspace.api.documents.update(document.id, document.revision, { name: name.trim() }),
			{ success: 'ui.ws.documents.renamed' },
		);
	}

	async move(document: StoredDocument, folderId: FolderId | null) {
		return this.moveAll([document], folderId);
	}

	/** Moves files into a folder; the toast offers to put each back where it was. */
	async moveAll(documents: StoredDocument[], folderId: FolderId | null) {
		const api = this.#workspace.api.documents;
		const moving = documents.filter((document) => document.folderId !== folderId);
		if (moving.length === 0) return null;
		return this.#workspace.run(
			async () => {
				for (const document of moving) await api.update(document.id, document.revision, { folderId });
			},
			{
				success: moving.length > 1 ? 'ui.ws.documents.moved_many' : 'ui.ws.documents.moved',
				successParams: { count: moving.length },
				undo: async () => {
					for (const document of moving) {
						const current = await api.get(document.id);
						await api.update(current.id, current.revision, { folderId: document.folderId });
					}
				},
			},
		);
	}

	/**
	 * Where a file or folder can be moved, «All files» first, each folder named with its path. A folder cannot
	 * go into itself or below; files cannot go where they all already are.
	 */
	moveTargets(item: { folder: Folder } | { documents: StoredDocument[] }): { id: FolderId | null; label: string }[] {
		return this.folderChoices().filter((target) =>
			'folder' in item
				? this.canMoveFolder(item.folder, target.id)
				: item.documents.some((document) => document.folderId !== target.id),
		);
	}

	/** Every place a file can go, «All files» first, each folder named with its path. */
	folderChoices(): { id: FolderId | null; label: string }[] {
		return [
			{ id: null as FolderId | null, label: this.#workspace.t('ui.ws.documents.all_files') },
			...this.folders.map((candidate) => ({
				id: candidate.id as FolderId | null,
				label: folderPath(this.folders, candidate.id)
					.map((part) => part.name)
					.join(' / '),
			})),
		].sort((left, right) =>
			left.id === null ? -1 : right.id === null ? 1 : left.label.localeCompare(right.label, 'de'),
		);
	}

	async link(document: StoredDocument, contact: PartyView) {
		if (document.targets.some((target) => target.kind === 'party' && target.id === contact.id)) return;
		return this.#workspace.run(
			() =>
				this.#workspace.api.documents.update(document.id, document.revision, {
					targets: [...document.targets, { kind: 'party', id: contact.id }],
				}),
			{ success: 'ui.ws.documents.linked' },
		);
	}

	async remove(documents: StoredDocument[]) {
		const api = this.#workspace.api.documents;
		const removable = documents.filter((document) => !document.locked);
		if (removable.length === 0) return;
		await this.#workspace.run(
			async () => {
				for (const document of removable) {
					await api.remove(document.id);
					this.#workspace.documentFiles.rememberRemoved(document);
				}
			},
			{
				success: removable.length > 1 ? 'ui.ws.documents.deleted_many' : 'ui.ws.documents.deleted',
				successParams: { name: removable[0].name, count: removable.length },
				undo: async () => {
					for (const document of removable) {
						await api.restore(document);
						this.#workspace.documentFiles.forgetRemoved(document.id);
					}
				},
			},
		);
	}
}
