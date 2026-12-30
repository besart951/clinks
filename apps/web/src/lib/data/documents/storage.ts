import { maxDocumentBytes } from '@clinks/contracts/workspace-schemas';
import type { StoredDocument } from '@clinks/domain/documents';
import { documentProblem } from '@clinks/domain/documents';
import { newId } from '@clinks/domain/ids';
import { ApiError } from '../api-error.ts';
import { bytesOf } from '../data-url.ts';
import { checksum } from '../file-checksum.ts';
import type { ApiRequests, Downloads } from '../http.ts';
import type { DocumentHistory, DocumentStorage, DocumentVersion, RemovedFile } from './files.ts';
import { directPut, retryTransfer, type Report } from './transfer.ts';

/** The server owns the bin. Downloads can go through storage or the authenticated relay. */
export function remoteDocuments(client: ApiRequests & Downloads, t: (key: string) => string): DocumentStorage {
	return {
		history: remoteHistory(client, t),
		usage: () => client.request('GET', '/documents/usage'),
		localTrash: null,
		trash: () => client.request<RemovedFile[]>('GET', '/documents/trash'),
		async recover(id) {
			await client.request('POST', '/documents/trash/' + id + '/restore', {});
		},
	};
}

function remoteHistory(client: ApiRequests & Downloads, t: (key: string) => string): DocumentHistory {
	return {
		async read(doc) {
			const base = '/documents/' + doc.id + '/versions/' + doc.dataUrl.slice('version:'.length);
			const { url } = await client.request<{ url: string }>('GET', base + '/download');
			try {
				return await bytesOf(url);
			} catch {
				const blob = await client.download(base + '/content');
				return new Uint8Array(await blob.arrayBuffer());
			}
		},
		list(doc: StoredDocument) {
			return client.request<DocumentVersion[]>('GET', `/documents/${doc.id}/versions`);
		},
		async restore(doc: StoredDocument, source: DocumentVersion) {
			const { id } = await client.request<{ id: string }>('POST', `/documents/${doc.id}/versions/${newId()}/commit`, {
				restoreFrom: source.id,
			});
			return { id, size: source.size, mimeType: source.mimeType };
		},
		async replace(doc: StoredDocument, file: File, report: Report = () => {}) {
			if (file.size > maxDocumentBytes) throw new ApiError('validation', t('error.ws.file_too_large'));
			const mimeType = file.type || 'application/octet-stream';
			const bytes = new Uint8Array(await file.arrayBuffer());
			const issue = documentProblem(file.name, mimeType, file.size, bytes);
			if (issue) throw new ApiError('validation', t(issue));
			const base = `/documents/${doc.id}/versions`;

			const metadata = { size: file.size, mimeType, checksum: await checksum(bytes) };
			const { url, id } = await retryTransfer(
				() => client.request<{ url: string; id: string }>('POST', base + '/upload', metadata),
				report,
			);
			const direct = await directPut(url, file.slice(0, file.size, mimeType), report);
			const path = base + '/' + id;
			await retryTransfer(() => {
				report({ stage: direct ? 'confirm' : 'relay' });
				return direct
					? client.request('POST', path + '/commit', {})
					: client.request(
							'PUT',
							path + '/content?mime=' + encodeURIComponent(mimeType),
							file.slice(0, file.size, 'application/octet-stream'),
						);
			}, report);
			report({ stage: 'saved' });
			return { id, size: file.size, mimeType };
		},
	};
}
