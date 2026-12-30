import type { DocumentShareCreated, DocumentShareView } from '@clinks/contracts/documents';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import { newId } from '@clinks/domain/ids';
import type { TableRequest } from '../../data/database.ts';
import type { DocumentSharing } from '../../data/documents/shares.ts';
import { appendAudit, type RequestContext } from '../../data/repository.ts';
import { allowedCaller, mockError } from '../repository.ts';

const day = 86_400_000;

export function demoDocumentSharing(db: TableRequest, context: RequestContext): DocumentSharing {
	return {
		list(documentId: string): Promise<DocumentShareView[]> {
			return db.request(() => {
				const { tenantId } = allowedCaller(context, 'documents.read');
				return db
					.table('documentShares')
					.filter((row) => row.tenantId === tenantId && row.documentId === documentId)
					.sort((left, right) => right.createdAt.localeCompare(left.createdAt))
					.map(({ id, expiresAt, revokedAt, openCount, createdAt }) => ({
						id,
						expiresAt,
						revokedAt,
						openCount,
						createdAt,
					}));
			});
		},

		create(documentId: string, days: 1 | 7 | 30): Promise<DocumentShareCreated> {
			return db.request(() => {
				const { tenantId, actorId } = allowedCaller(context, 'documents.write');
				const document = db.table('documents').find((row) => row.id === documentId && row.tenantId === tenantId);
				if (!document) throw mockError(context, 'not_found', 'error.ws.not_found');
				const now = new Date();
				const share = {
					id: newId(),
					tenantId,
					documentId,
					token: crypto.randomUUID().replaceAll('-', ''),
					expiresAt: new Date(now.getTime() + days * day).toISOString(),
					revokedAt: null,
					openCount: 0,
					createdAt: now.toISOString(),
				};
				db.table('documentShares').push(share);
				appendAudit(db, {
					tenantId,
					actorId,
					action: 'document.shared',
					target: { kind: 'document', id: documentId, label: document.name },
				});
				const { token, tenantId: _tenant, documentId: _document, ...view } = share;
				return { ...view, url: webLink(location.href, publicRoutes.documentShare(token)) };
			}, ['documentShares', 'audit']);
		},

		revoke(shareId: string): Promise<void> {
			return db.request(() => {
				const { tenantId } = allowedCaller(context, 'documents.write');
				const share = db.table('documentShares').find((row) => row.id === shareId && row.tenantId === tenantId);
				if (!share || share.revokedAt) throw mockError(context, 'not_found', 'error.ws.not_found');
				share.revokedAt = new Date().toISOString();
			}, ['documentShares']);
		},
	};
}
