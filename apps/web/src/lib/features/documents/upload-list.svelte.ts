import { newId, type DocumentId, type FolderId } from '@clinks/domain/ids';
import { documentProblem, type StoredDocument } from '@clinks/domain/documents';
import type { Workspace } from '../../workspace.svelte.ts';
import { ApiError } from '../../data/api-error.ts';
import { checksum, type Transfer } from '../../data/document-transfer.ts';
import { maxUploadBytes, uploadDocument } from '../collaboration/attachments.svelte.ts';

export type UploadState = Transfer | { stage: 'duplicate' | 'wait' };
type Item = { id: DocumentId; name: string; state: UploadState };

/** Keep filenames and progress only. The existing SQLite queue owns the durable bytes. */
export class UploadList {
	readonly #workspace: Workspace;
	items = $state<Item[]>([]);
	busy = $state(false);
	constructor(workspace: Workspace) {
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
	async add(
		input: FileList | File[],
		folderId: FolderId | null,
		existing: StoredDocument[],
		capacity?: { used: number; limit: number },
	) {
		if (!input.length || this.busy) return;
		const workspace = this.#workspace,
			tenant = workspace.session.tenantId;
		const files = Array.from(input);
		const pending = this.items.filter((i) => !['saved', 'duplicate', 'error'].includes(this.state(i).stage));
		this.items = [
			...pending,
			...files.map((file): Item => ({ id: newId<DocumentId>(), name: file.name, state: { stage: 'wait' } })),
		];
		const hashes = new Set<string>();
		let remaining = capacity ? capacity.limit - capacity.used : Infinity;
		this.busy = true;
		try {
			for (const [index, file] of files.entries()) {
				const item = this.items[pending.length + index];
				if (tenant !== workspace.session.tenantId) return;
				item.state = { stage: 'confirm' };
				try {
					if (file.size > maxUploadBytes) throw new ApiError('validation', workspace.t('error.ws.file_too_large'));
					const bytes = new Uint8Array(await file.arrayBuffer());
					const problem = documentProblem(file.name, file.type, file.size, bytes);
					if (problem) throw new ApiError('validation', workspace.t(problem));
					const hash = await checksum(bytes);
					const matches = existing.filter(
						(doc) => doc.folderId === folderId && doc.name === file.name && doc.size === file.size,
					);
					for (const doc of matches) {
						if (hashes.has(hash)) break;
						const blob = await workspace.documentFiles.blob(doc).catch(() => null);
						if (blob && (await checksum(new Uint8Array(await blob.arrayBuffer()))) === hash) hashes.add(hash);
					}
					if (hashes.has(hash)) {
						item.state = { stage: 'duplicate' };
						continue;
					}
					if (file.size > remaining) throw new ApiError('validation', workspace.t('error.ws.document_quota'));
					if (tenant !== workspace.session.tenantId) return;
					await uploadDocument(workspace, file, { folderId, id: item.id });
					remaining -= file.size;
					hashes.add(hash);
					item.state = { stage: workspace.sync ? 'queued' : 'saved' };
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
