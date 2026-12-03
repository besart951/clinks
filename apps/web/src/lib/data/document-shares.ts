import type {
	DocumentShareCreated,
	DocumentShareView,
	SharedFile,
	SharedFileDetails,
} from '@clinks/contracts/documents';
import type { ApiClient } from './api-client.ts';

/** «Teilen-Link» on the API: made and ended in the workspace, opened without an account. */
export class RemoteDocumentShares {
	readonly #client: ApiClient;
	constructor(client: ApiClient) {
		this.#client = client;
	}

	list(documentId: string): Promise<DocumentShareView[]> {
		return this.#client.request<DocumentShareView[]>('GET', `/documents/${documentId}/shares`);
	}

	create(documentId: string, days: 1 | 7 | 30): Promise<DocumentShareCreated> {
		return this.#client.request<DocumentShareCreated>('POST', `/documents/${documentId}/shares`, { days });
	}

	revoke(shareId: string): Promise<void> {
		return this.#client.request<void>('DELETE', `/document-shares/${shareId}`);
	}

	details(token: string): Promise<SharedFileDetails> {
		return this.#client.request<SharedFileDetails>('GET', `/shares/${encodeURIComponent(token)}`);
	}

	open(token: string): Promise<SharedFile> {
		return this.#client.request<SharedFile>('POST', `/shares/${encodeURIComponent(token)}`);
	}
}

/** The screens' view of it: `RemoteDocumentShares` on the API, `MockDocumentShares` in the demo. */
export type DocumentSharesService = Pick<RemoteDocumentShares, keyof RemoteDocumentShares>;
