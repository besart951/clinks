import type {
	DocumentShareCreated,
	DocumentShareView,
	SharedFile,
	SharedFileDetails,
} from '@clinks/contracts/documents';
import type { ApiRequests, RecipientRequests } from '../http.ts';

export interface DocumentSharing {
	list(documentId: string): Promise<DocumentShareView[]>;
	create(documentId: string, days: 1 | 7 | 30): Promise<DocumentShareCreated>;
	revoke(shareId: string): Promise<void>;
}
export interface SharedFiles {
	details(token: string): Promise<SharedFileDetails>;
	open(token: string): Promise<SharedFile>;
}
export type DocumentSharesService = DocumentSharing & SharedFiles;

export function remoteDocumentSharing(client: ApiRequests): DocumentSharing {
	return {
		list(documentId: string): Promise<DocumentShareView[]> {
			return client.request<DocumentShareView[]>('GET', `/documents/${documentId}/shares`);
		},

		create(documentId: string, days: 1 | 7 | 30): Promise<DocumentShareCreated> {
			return client.request<DocumentShareCreated>('POST', `/documents/${documentId}/shares`, { days });
		},

		revoke(shareId: string): Promise<void> {
			return client.request<void>('DELETE', `/document-shares/${shareId}`);
		},
	};
}
export function remoteSharedFiles(recipient: RecipientRequests): SharedFiles {
	return {
		details(token: string): Promise<SharedFileDetails> {
			return recipient.request<SharedFileDetails>('GET', `/shares/${encodeURIComponent(token)}`);
		},

		open(token: string): Promise<SharedFile> {
			return recipient.request<SharedFile>('POST', `/shares/${encodeURIComponent(token)}`);
		},
	};
}
