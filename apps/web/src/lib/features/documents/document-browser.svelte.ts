import type { Folder, StoredDocument } from '@clinks/domain/documents';
import type { FolderId } from '@clinks/domain/ids';
import { excerpt } from '@clinks/domain/search-text';
import { SvelteSet } from 'svelte/reactivity';
import type { DocumentsData } from './document-catalog.ts';
import type { DocumentPreferences } from './document-preferences.svelte.ts';
import { sortDocuments } from './document-sort.ts';

/** A view across all folders: the files opened last on this device, or those attached to a contact. */
export const shortcutLabels = { recent: 'ui.ws.documents.recent', linked: 'ui.ws.documents.linked_contacts' } as const;
export type DocumentShortcut = keyof typeof shortcutLabels;
/** Narrows the files shown to one kind. */
export const documentKinds = ['all', 'pdf', 'image', 'other'] as const;
export type DocumentKind = (typeof documentKinds)[number];

function kindOf(document: StoredDocument): Exclude<DocumentKind, 'all'> {
	if (document.mimeType === 'application/pdf') return 'pdf';
	return document.mimeType.startsWith('image/') ? 'image' : 'other';
}

/** Navigation and filtering have no access to a repository or a file store. */
export class DocumentBrowser {
	readonly expanded = new SvelteSet<FolderId>();
	constructor(
		private readonly read: () => DocumentsData,
		private readonly preferences: Pick<DocumentPreferences, 'sort' | 'pinned' | 'recent'>,
		private readonly allFilesLabel: () => string,
	) {}

	folderId = $state<FolderId | null>(null);
	/** Set while a view across folders is open instead of a folder. */
	shortcut = $state<DocumentShortcut | null>(null);
	kind = $state<DocumentKind>('all');
	search = $state('');

	get folders() {
		return this.read().folders;
	}
	get documents() {
		return this.read().documents;
	}
	get path() {
		return this.read().tree.path(this.folderId);
	}
	childrenOf(parentId: FolderId | null) {
		return this.read().tree.children(parentId);
	}

	get linkedFiles(): StoredDocument[] {
		return this.documents.filter((document) => document.targets.some((target) => target.kind === 'party'));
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
		for (const folder of this.read().tree.path(folderId)) this.expanded.add(folder.id);
	}

	toggle(folderId: FolderId) {
		if (this.expanded.has(folderId)) this.expanded.delete(folderId);
		else this.expanded.add(folderId);
	}

	canMoveFolder(folder: Folder, parentId: FolderId | null) {
		return this.read().tree.canMove(folder.id, parentId);
	}

	get files(): StoredDocument[] {
		const query = this.search.trim().toLowerCase();
		const all = this.documents;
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
		return this.shortcut === 'recent' && !query ? shown : sortDocuments(shown, this.preferences.sort);
	}

	/** The folders shown as tiles: those of the open folder, none in a search or a view across folders. */
	get tiles(): readonly Folder[] {
		return this.search.trim() || this.shortcut ? [] : this.childrenOf(this.folderId);
	}

	/** Where the search found a file by its text (not its name): the words around the match. */
	excerptOf(document: StoredDocument): string | null {
		const query = this.search.trim();
		if (!query || !document.searchText || document.name.toLowerCase().includes(query.toLowerCase())) return null;
		return excerpt(document.searchText, query);
	}

	get pinnedFolders(): Folder[] {
		return this.preferences.pinned.flatMap((id) => this.folders.filter((folder) => folder.id === id));
	}

	/** The files opened last on this device that still exist, newest first. */
	get recentFiles(): StoredDocument[] {
		const documents = this.documents;
		return this.preferences.recent.flatMap((id) => documents.filter((document) => document.id === id));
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
			{ id: null as FolderId | null, label: this.allFilesLabel() },
			...this.folders.map((candidate) => ({
				id: candidate.id as FolderId | null,
				label: this.read()
					.tree.path(candidate.id)
					.map((part) => part.name)
					.join(' / '),
			})),
		].sort((left, right) =>
			left.id === null ? -1 : right.id === null ? 1 : left.label.localeCompare(right.label, 'de'),
		);
	}
}
