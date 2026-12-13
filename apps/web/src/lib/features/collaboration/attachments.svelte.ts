import { documentProblem } from '@clinks/domain/documents';
import type { DocumentId } from '@clinks/domain/ids';
import { searchableText } from '@clinks/domain/search-text';
import type { AttachmentTarget, StoredDocument } from '@clinks/domain/documents';
import { ApiError } from '../../data/api-error.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';

import { maxDocumentBytes } from '@clinks/contracts/workspace-schemas';
export const maxUploadBytes = maxDocumentBytes;

/** Uploads one browser file into the tenant document repository. */
export async function uploadDocument(
	workspace: Workspace,
	file: File,
	options: { id?: DocumentId; folderId?: StoredDocument['folderId']; target?: AttachmentTarget },
) {
	const tenant = workspace.session.tenantId;
	if (file.size > maxUploadBytes) throw new ApiError('validation', workspace.t('error.ws.file_too_large'));
	const problem = documentProblem(
		file.name,
		file.type,
		file.size,
		new Uint8Array(await file.slice(0, 16).arrayBuffer()),
	);
	if (problem) throw new ApiError('validation', workspace.t(problem));
	const dataUrl = await workspace.platform.files.readAsDataUrl(file);
	const searchText = file.type.startsWith('text/') ? searchableText(await file.text()) : null;
	if (tenant !== workspace.session.tenantId) throw new ApiError('unauthorized', workspace.t('error.unauthorized'));
	return workspace.api.documents.create(
		{
			name: file.name,
			folderId: options.folderId ?? null,
			mimeType: file.type || 'application/octet-stream',
			size: file.size,
			dataUrl,
			targets: options.target ? [options.target] : [],
			uploadedBy: workspace.session.user!.id,
			locked: false,
			// The demo reads text files itself; with the API the server reads every file (services/document-text.ts).
			searchText,
		},
		options.id,
	);
}

export function formatBytes(bytes: number, format: (value: number) => string): string {
	if (bytes < 1024) return `${format(bytes)} B`;
	if (bytes < 1024 * 1024) return `${format(Math.round(bytes / 102.4) / 10)} KB`;
	return `${format(Math.round(bytes / 104857.6) / 10)} MB`;
}

/** What a folder or the whole store occupies: kilobytes, megabytes or gigabytes, never bare bytes. */
export function formatStorage(bytes: number, format: (value: number) => string): string {
	if (bytes <= 0) return `${format(0)} KB`;
	const tenths = (value: number) => format(Math.max(1, Math.round(value * 10)) / 10);
	if (bytes < 1024 ** 2) return `${tenths(bytes / 1024)} KB`;
	if (bytes < 1024 ** 3) return `${tenths(bytes / 1024 ** 2)} MB`;
	return `${tenths(bytes / 1024 ** 3)} GB`;
}

/** Files attached to one record. */
export class AttachmentsModel {
	readonly resource: Resource<StoredDocument[]>;
	uploading = $state(false);
	#workspace: Workspace;
	#target: AttachmentTarget;

	constructor(workspace: Workspace, target: AttachmentTarget) {
		this.#workspace = workspace;
		this.#target = target;
		this.resource = new Resource(workspace.db, ['documents'], () =>
			workspace.api.documents.list((row) =>
				row.targets.some((candidate) => candidate.kind === target.kind && candidate.id === target.id),
			),
		);
	}

	async upload(files: FileList | null) {
		if (!files || files.length === 0) return;
		const tenant = this.#workspace.session.tenantId;
		this.uploading = true;
		for (const file of files) {
			if (tenant !== this.#workspace.session.tenantId) break;
			await this.#workspace.run(() => uploadDocument(this.#workspace, file, { target: this.#target }), {
				success: 'ui.ws.documents.uploaded',
				successParams: { name: file.name },
			});
		}
		this.uploading = false;
	}

	async detach(document: StoredDocument) {
		const targets = document.targets.filter(
			(candidate) => !(candidate.kind === this.#target.kind && candidate.id === this.#target.id),
		);
		await this.#workspace.run(() => this.#workspace.api.documents.update(document.id, document.revision, { targets }), {
			success: 'ui.ws.documents.detached',
			successParams: { name: document.name },
		});
	}
}
