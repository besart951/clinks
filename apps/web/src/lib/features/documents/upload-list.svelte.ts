import { newId, type DocumentId, type FolderId } from '@clinks/domain/ids';
import type { StoredDocument } from '@clinks/domain/documents';
import { ApiError } from '../../data/api-error.ts';
import type { Transfer } from '../../data/documents/transfer.ts';
import { UploadBatch, type BatchContext, type Capacity } from './upload-batch.ts';

type UploadListContext = BatchContext & {
	readonly sync: { readonly transfers: Pick<ReadonlyMap<string, Transfer>, 'get'> } | null;
};
export type UploadState = Transfer | { stage: 'duplicate' | 'wait' };
type Item = { id: DocumentId; name: string; state: UploadState };

/** Keep filenames and progress only. The existing SQLite queue owns the durable bytes. */
export class UploadList {
	readonly #workspace: UploadListContext;
	items = $state<Item[]>([]);
	busy = $state(false);
	constructor(workspace: UploadListContext) {
		this.#workspace = workspace;
	}
	state(item: Item): UploadState {
		return this.#workspace.sync?.transfers.get(item.id) ?? item.state;
	}
	get saved() {
		return this.items.filter((i) => this.state(i).stage === 'saved').length;
	}
	get issues() {
		return this.items.filter((i) => ['duplicate', 'error'].includes(this.state(i).stage)).length;
	}
	clear() {
		this.items = [];
	}
	async add(input: FileList | File[], folderId: FolderId | null, existing: StoredDocument[], capacity?: Capacity) {
		if (!input.length || this.busy) return;
		const workspace = this.#workspace;
		const batch = new UploadBatch(workspace, folderId, existing, capacity);
		const files = Array.from(input);
		const pending = this.items.filter((i) => !['saved', 'duplicate', 'error'].includes(this.state(i).stage));
		this.items = [
			...pending,
			...files.map((file): Item => ({ id: newId<DocumentId>(), name: file.name, state: { stage: 'wait' } })),
		];
		const queued = this.items.slice(pending.length);
		this.busy = true;
		try {
			for (const [index, file] of files.entries()) {
				if (!batch.active()) break;
				const item = queued[index];
				item.state = { stage: 'confirm' };
				try {
					const outcome = await batch.add(file, item.id);
					item.state = { stage: outcome === 'duplicate' ? 'duplicate' : workspace.sync ? 'queued' : 'saved' };
				} catch (error) {
					item.state = {
						stage: 'error',
						message: error instanceof ApiError ? error.message : workspace.t('error.ws.document_failed'),
					};
				}
			}
		} finally {
			this.busy = false;
		}
	}
}
