import type { StoredDocument } from '@clinks/domain/documents';
import type { DocumentId, FolderId } from '@clinks/domain/ids';
import { ApiError } from '../../data/api-error.ts';
import { checksum } from '../../data/file-checksum.ts';
import { sessionScope } from '../../data/session-scope.ts';
import { prepareDocument, type DocumentUpload } from './upload.ts';

export type Capacity = { used: number; limit: number };
export type BatchContext = DocumentUpload & {
	readonly documentFiles: { blob(document: StoredDocument): Promise<Blob> };
};

/** A selection is processed in order. Only a successful write spends quota. */
export class UploadBatch {
	readonly #scope: ReturnType<typeof sessionScope>;
	readonly #hashes = new Set<string>();
	#remaining: number;

	constructor(
		private readonly workspace: BatchContext,
		private readonly folderId: FolderId | null,
		private readonly existing: readonly StoredDocument[],
		capacity?: Capacity,
	) {
		this.#scope = sessionScope(workspace);
		this.#remaining = capacity ? capacity.limit - capacity.used : Infinity;
	}

	active() {
		return this.#scope.active();
	}

	async #duplicate(file: File, hash: string) {
		if (this.#hashes.has(hash)) return true;
		for (const document of this.existing) {
			if (document.folderId !== this.folderId || document.name !== file.name || document.size !== file.size) continue;
			this.#scope.check();
			const blob = await this.workspace.documentFiles.blob(document).catch(() => null);
			if (blob && (await checksum(new Uint8Array(await blob.arrayBuffer()))) === hash) return true;
		}
		return false;
	}

	async add(file: File, id: DocumentId) {
		this.#scope.check();
		const save = await prepareDocument(this.workspace, file);
		const hash = await checksum(new Uint8Array(await file.arrayBuffer()));
		if (await this.#duplicate(file, hash)) {
			this.#hashes.add(hash);
			return 'duplicate';
		}
		if (file.size > this.#remaining) throw new ApiError('validation', this.workspace.t('error.ws.document_quota'));
		await save({ folderId: this.folderId, id });
		this.#scope.check();
		this.#remaining -= file.size;
		this.#hashes.add(hash);
		return 'accepted';
	}
}
