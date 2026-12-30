import type { AttachmentTarget, StoredDocument } from '@clinks/domain/documents';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { uploadDocument } from '../documents/upload.ts';

type AttachmentsContext = Pick<Workspace, 'changes' | 'run' | 't'> & {
	readonly api: Pick<Workspace['api'], 'documents'>;
	readonly platform: Pick<Workspace['platform'], 'files'>;
	readonly session: Pick<Workspace['session'], 'tenantId' | 'user'>;
};
/** Files attached to one record. */
export class AttachmentsModel {
	readonly resource: Resource<StoredDocument[]>;
	uploading = $state(false);
	#workspace: AttachmentsContext;
	#target: AttachmentTarget;

	constructor(workspace: AttachmentsContext, target: AttachmentTarget) {
		this.#workspace = workspace;
		this.#target = target;
		this.resource = new Resource(workspace.changes, ['documents'], () =>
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
