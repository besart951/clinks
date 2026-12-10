import type { DocumentId, ExpenseId, FolderId, InvoiceId, PartyId, TaskId, UserId } from './ids.ts';
import type { TenantOwned } from './records.ts';

// Folders and stored documents, and what a document can be attached to.

export type Folder = TenantOwned<FolderId> & {
	name: string;
	parentId: FolderId | null;
};

export type AttachmentTarget =
	| { kind: 'party'; id: PartyId }
	| { kind: 'task'; id: TaskId }
	| { kind: 'invoice'; id: InvoiceId }
	| { kind: 'expense'; id: ExpenseId };

export type StoredDocument = TenantOwned<DocumentId> & {
	name: string;
	folderId: FolderId | null;
	mimeType: string;
	size: number;
	dataUrl: string;
	targets: AttachmentTarget[];
	uploadedBy: UserId;
	/** An archived file (an issued invoice or reminder): it can no longer be renamed, replaced or deleted. */
	locked: boolean;
	/** The file's text, read by the server for the search; absent until read, and for files without text. */
	searchText?: string | null;
};
