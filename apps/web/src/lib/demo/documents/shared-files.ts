import type { SharedFile, SharedFileDetails } from '@clinks/contracts/documents';
import type { TableRequest } from '../../data/database.ts';
import type { SharedFiles } from '../../data/documents/shares.ts';
import { type RequestContext } from '../../data/repository.ts';
import { mockError } from '../repository.ts';

export function demoSharedFiles(db: TableRequest, context: Pick<RequestContext, 'localize'>): SharedFiles {
	function find(token: string) {
		const share = db.table('documentShares').find((row) => row.token === token);
		const document =
			share && db.table('documents').find((row) => row.id === share.documentId && row.tenantId === share.tenantId);
		if (!token || !share || !document || share.revokedAt || !(Date.parse(share.expiresAt) > Date.now()))
			throw mockError(context, 'not_found', 'error.ws.share_invalid');
		return { share, document };
	}

	return {
		details(token: string): Promise<SharedFileDetails> {
			return db.request(() => {
				const { share, document } = find(token);
				const tenant = db.table('tenants').find((row) => row.id === share.tenantId);
				return { tenantName: tenant?.name ?? '', name: document.name, size: document.size, expiresAt: share.expiresAt };
			});
		},

		open(token: string): Promise<SharedFile> {
			return db.request(() => {
				const { share, document } = find(token);
				share.openCount += 1;
				return { name: document.name, mimeType: document.mimeType, url: document.dataUrl };
			}, ['documentShares']);
		},
	};
}
