import type { StoredDocument } from '@clinks/domain/documents';
import type { DocumentStorage } from '../../data/documents/files.ts';
import type { RequestContext } from '../../data/repository.ts';
import { mockError } from '../repository.ts';

/** The demo has inline files and a transient bin scoped to the current workspace. */
export function demoDocuments(context: RequestContext): DocumentStorage {
	const bin = new Map<string, StoredDocument>();
	return {
		history: null,
		usage: null,
		localTrash: {
			remember(doc) {
				if (doc.tenantId === context.tenantId()) bin.set(doc.id, doc);
			},
			forget(id) {
				if (bin.get(id)?.tenantId === context.tenantId()) bin.delete(id);
			},
		},
		async trash(tenantId) {
			if (tenantId !== context.tenantId() || !context.can('documents.read')) return [];
			return [...bin.values()].filter((doc) => doc.tenantId === tenantId).map(({ id, name }) => ({ id, name }));
		},
		async recover(id, restore) {
			const doc = bin.get(id);
			if (!doc || doc.tenantId !== context.tenantId()) throw mockError(context, 'not_found', 'error.ws.not_found');
			if (!context.can('documents.write')) throw mockError(context, 'forbidden', 'error.forbidden');
			await restore({ ...doc, targets: [] });
			bin.delete(id);
		},
	};
}
