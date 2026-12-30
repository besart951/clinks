import type { DocumentId } from '@clinks/domain/ids';
import type { StoredDocument } from '@clinks/domain/documents';
import type { CommittedVersion, DocumentVersion } from '../../data/documents/files.ts';

type Pending = {
	tenantId: StoredDocument['tenantId'];
	older: Set<string>;
	content: Pick<StoredDocument, 'dataUrl' | 'mimeType' | 'size'>;
};

/** The API can acknowledge several commits while PowerSync still has the previous row.
 * Only project over known predecessors. A concurrent version from another device wins. */
export class ConfirmedVersions {
	readonly #pending = new Map<DocumentId, Pending>();

	confirm(doc: StoredDocument, { id, size, mimeType }: CommittedVersion, history: readonly DocumentVersion[]) {
		const older = new Set(history.map((version) => 'version:' + version.id));
		older.add(doc.dataUrl);
		this.#pending.set(doc.id, { tenantId: doc.tenantId, older, content: { dataUrl: 'version:' + id, size, mimeType } });
	}

	apply(documents: StoredDocument[]): StoredDocument[] {
		return this.#pending.size ? documents.map((doc) => this.reconcile(doc)) : documents;
	}

	reconcile(doc: StoredDocument): StoredDocument {
		const pending = this.#pending.get(doc.id);
		if (!pending || pending.tenantId !== doc.tenantId) return doc;
		if (pending.older.has(doc.dataUrl)) return { ...doc, ...pending.content };
		this.#pending.delete(doc.id);
		return doc;
	}
}
