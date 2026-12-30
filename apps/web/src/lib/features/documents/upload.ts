import type { Draft } from '@clinks/contracts/repository';
import { maxDocumentBytes } from '@clinks/contracts/workspace-schemas';
import type { AttachmentTarget, StoredDocument } from '@clinks/domain/documents';
import { documentProblem } from '@clinks/domain/documents';
import type { DocumentId } from '@clinks/domain/ids';
import { searchableText } from '@clinks/domain/search-text';
import { ApiError } from '../../data/api-error.ts';
import { sessionScope, type ScopedSource } from '../../data/session-scope.ts';
import type { Workspace } from '../../workspace-context.ts';

export type FileReaderContext = ScopedSource & {
	readonly platform: { readonly files: Pick<Workspace['platform']['files'], 'readAsDataUrl'> };
};
export type DocumentUpload = FileReaderContext & {
	readonly api: { readonly documents: Pick<Workspace['api']['documents'], 'create'> };
};
type Destination = { id?: DocumentId; folderId?: StoredDocument['folderId']; target?: AttachmentTarget };

/** Hold the session across duplicate checks and reading the file's contents.
 * No bytes enter the durable queue before the caller accepts the file. */
export async function prepareDocumentDraft(workspace: FileReaderContext, file: File) {
	const scope = sessionScope(workspace);
	if (file.size > maxDocumentBytes) throw new ApiError('validation', workspace.t('error.ws.file_too_large'));
	const problem = documentProblem(
		file.name,
		file.type,
		file.size,
		new Uint8Array(await file.slice(0, 16).arrayBuffer()),
	);
	if (problem) throw new ApiError('validation', workspace.t(problem));
	scope.check();
	return async (options: Omit<Destination, 'id'> = {}): Promise<Draft<StoredDocument>> => {
		scope.check();
		const dataUrl = await workspace.platform.files.readAsDataUrl(file);
		const searchText = file.type.startsWith('text/') ? searchableText(await file.text()) : null;
		scope.check();
		return {
			name: file.name,
			folderId: options.folderId ?? null,
			mimeType: file.type || 'application/octet-stream',
			size: file.size,
			dataUrl,
			targets: options.target ? [options.target] : [],
			uploadedBy: scope.userId,
			locked: false,
			// The demo reads text files itself; with the API the server reads every file.
			searchText,
		};
	};
}

export async function prepareDocument(workspace: DocumentUpload, file: File) {
	const scope = sessionScope(workspace);
	const read = await prepareDocumentDraft(workspace, file);
	return async (options: Destination) => {
		const draft = await read(options);
		scope.check();
		return workspace.api.documents.create(draft, options.id);
	};
}

export async function uploadDocument(workspace: DocumentUpload, file: File, options: Destination) {
	const save = await prepareDocument(workspace, file);
	return save(options);
}
