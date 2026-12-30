import { sessionScope, type ScopedSource } from '../session-scope.ts';
import { type Report } from './transfer.ts';
import type { StoredDocument } from '@clinks/domain/documents';
import type { OfflineDocuments } from './offline.ts';
import type { FileStore } from '../../platform/types.ts';
import { ApiError } from '../api-error.ts';
import { bytesOf } from '../data-url.ts';
export interface DocumentVersion {
	id: string;
	size: number;
	mimeType: string;
	createdAt: string;
}

export type DocumentPreview = StoredDocument & { text: string; file: Blob; source: StoredDocument };

export type RemovedFile = { id: string; name: string };
export type CommittedVersion = Pick<DocumentVersion, 'id' | 'mimeType' | 'size'>;

export interface DocumentHistory {
	read(doc: StoredDocument): Promise<Uint8Array>;
	list(doc: StoredDocument): Promise<DocumentVersion[]>;
	restore(doc: StoredDocument, source: DocumentVersion): Promise<CommittedVersion>;
	replace(doc: StoredDocument, file: File, report?: Report): Promise<CommittedVersion>;
}
export interface DocumentStorage {
	readonly history: DocumentHistory | null;
	readonly usage: (() => Promise<{ used: number; limit: number }>) | null;
	readonly localTrash: { remember(doc: StoredDocument): void; forget(id: string): void } | null;
	trash(tenantId: string): Promise<RemovedFile[]>;
	recover(id: string, restore: (doc: StoredDocument) => Promise<unknown>): Promise<void>;
}

export class DocumentFiles {
	readonly history: DocumentStorage['history'];
	readonly usage: DocumentStorage['usage'];
	readonly #storage: DocumentStorage;
	readonly #files: Pick<FileStore, 'save' | 'readAsDataUrl'>;
	readonly #offline: Pick<OfflineDocuments, 'read' | 'refresh'>;
	readonly #source: ScopedSource;

	constructor(
		storage: DocumentStorage,
		files: Pick<FileStore, 'save' | 'readAsDataUrl'>,
		offline: Pick<OfflineDocuments, 'read' | 'refresh'>,
		source: ScopedSource,
	) {
		this.#storage = storage;
		this.history = storage.history;
		this.usage = storage.usage;
		this.#files = files;
		this.#offline = offline;
		this.#source = source;
	}

	rememberRemoved(doc: StoredDocument) {
		this.#storage.localTrash?.remember(doc);
	}
	forgetRemoved(id: string) {
		this.#storage.localTrash?.forget(id);
	}
	trash(tenantId: string) {
		return this.#storage.trash(tenantId);
	}
	recover(id: string, restore: (doc: StoredDocument) => Promise<unknown>) {
		return this.#storage.recover(id, restore);
	}
	/** The bytes of the file's current version: the copy on the device when it is kept offline, else downloaded. */
	async blob(doc: StoredDocument) {
		const scope = sessionScope(this.#source, doc.tenantId);
		const kept = await this.#offline.read(doc);
		scope.check();
		if (kept) return new File([kept], doc.name, { type: doc.mimeType });
		const file = await this.#download(doc);
		scope.check();
		return file;
	}

	refreshOffline(keep: readonly StoredDocument[], active: () => boolean) {
		return this.#offline.refresh(keep, (doc) => this.#download(doc), active);
	}
	async #download(doc: StoredDocument) {
		let bytes: Uint8Array;
		if (doc.dataUrl.startsWith('version:')) {
			if (!this.history) throw new ApiError('validation', this.#source.t('error.ws.unavailable'));
			bytes = await this.history.read(doc);
		} else {
			bytes = await bytesOf(doc.dataUrl).catch(() => {
				throw new ApiError('offline', this.#source.t('error.ws.offline'));
			});
		}
		return new File([new Uint8Array(bytes)], doc.name, { type: doc.mimeType });
	}
	async preview(doc: StoredDocument): Promise<DocumentPreview> {
		const scope = sessionScope(this.#source, doc.tenantId);
		const file = await this.blob(doc);
		const preview = {
			...doc,
			source: doc,
			file,
			dataUrl:
				doc.mimeType.startsWith('image/') && !doc.dataUrl.startsWith('data:')
					? await this.#files.readAsDataUrl(file)
					: doc.dataUrl,
			text: doc.mimeType.startsWith('text/') ? await file.text() : '',
		};
		scope.check();
		return preview;
	}
	async save(doc: StoredDocument) {
		const scope = sessionScope(this.#source, doc.tenantId);
		const blob = await this.blob(doc);
		scope.check();
		this.#files.save(blob, doc.name);
	}
}
