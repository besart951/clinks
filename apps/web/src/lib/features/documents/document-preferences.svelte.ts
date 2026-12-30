import type { Folder, StoredDocument } from '@clinks/domain/documents';
import type { DocumentId, FolderId, TenantId } from '@clinks/domain/ids';
import type { Preferences } from '../../platform/types.ts';
import { defaultSort, nextSort, remember, type DocumentSort, type DocumentSortKey } from './document-sort.ts';
import { documentPreferencePrefix, tenantScopedKeys } from './preferences.ts';

/** How the files show: rows with columns, or tiles with a picture. */
export type DocumentView = 'table' | 'cards';

const prefix = documentPreferencePrefix;

/** The folder and file choices belong to the workspace that opened this view. */
export class DocumentPreferences {
	/** Kept on the device, like other view settings: order, view, pinned folders and recently opened files. */
	sort = $state<DocumentSort>(defaultSort);
	view = $state<DocumentView>('table');
	pinned = $state<FolderId[]>([]);
	/** Folders whose files are kept on this device, with their subfolders. */
	offline = $state<FolderId[]>([]);
	recent = $state<DocumentId[]>([]);

	constructor(
		private readonly storage: Pick<Preferences, 'read' | 'write'>,
		private readonly tenant: TenantId | null,
		private readonly active: () => boolean,
	) {
		this.sort = storage.read(`${prefix}sort`, defaultSort);
		this.view = storage.read<DocumentView>(`${prefix}view`, 'table');
		this.pinned = storage.read<FolderId[]>(this.#tenantKey('pinned'), []);
		this.offline = storage.read<FolderId[]>(this.#tenantKey('offline'), []);
		this.recent = storage.read<DocumentId[]>(this.#tenantKey('recent'), []);
	}

	setSort(key: DocumentSortKey) {
		this.sort = nextSort(this.sort, key);
		this.storage.write(`${prefix}sort`, $state.snapshot(this.sort));
	}

	setView(view: DocumentView) {
		this.view = view;
		this.storage.write(`${prefix}view`, $state.snapshot(view));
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

	toggleOffline(folder: Folder) {
		const on = !this.isOffline(folder);
		this.offline = on ? [...this.offline, folder.id] : this.offline.filter((id) => id !== folder.id);
		this.#keep('offline', this.offline);

		return on;
	}

	opened(document: StoredDocument) {
		this.recent = remember(this.recent, document.id);
		this.#keep('recent', this.recent);
	}

	#tenantKey(key: (typeof tenantScopedKeys)[number]) {
		const tenantId = this.tenant;
		return tenantId ? `${prefix}${tenantId}.${key}` : `${prefix}${key}`;
	}

	#keep(key: (typeof tenantScopedKeys)[number], value: unknown) {
		if (this.tenant && this.active()) this.storage.write(this.#tenantKey(key), $state.snapshot(value));
	}
}
