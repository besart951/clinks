import type { DocumentId, ExpenseId, FolderId, InvoiceId, PartyId, TaskId, UserId } from '../shared/ids.ts';
import type { TenantOwned } from '../shared/records.ts';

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

/** A narrow deny-list for active content and signature checks for formats previewed in the app. */
export function documentProblem(name: string, mimeType: string, size: number, prefix?: Uint8Array) {
	if (size <= 0) return 'error.ws.document_empty';
	const mime = mimeType.split(';', 1)[0].trim().toLowerCase();
	if (
		!name.trim() ||
		[...name].some((character) => character.charCodeAt(0) < 32) ||
		/\.(?:exe|msi|cmd|bat|ps1|vbs|jar|com|scr|html?|xhtml|svgz?|js|mjs|sh|lnk)[. ]*$/iu.test(name) ||
		/^(?:text\/(?:html|javascript)|image\/svg\+xml|application\/(?:javascript|x-msdownload|x-dosexec|x-sh|x-executable|xhtml\+xml))$/u.test(
			mime,
		)
	)
		return 'error.ws.document_type';
	if (!prefix) return null;
	const starts = (...bytes: number[]) => bytes.every((byte, i) => prefix[i] === byte);
	if (
		starts(77, 90) ||
		starts(127, 69, 76, 70) ||
		starts(35, 33) ||
		((mime === 'application/pdf' || /\.pdf$/iu.test(name)) && !starts(37, 80, 68, 70, 45)) ||
		((mime === 'image/png' || /\.png$/iu.test(name)) && !starts(137, 80, 78, 71, 13, 10, 26, 10)) ||
		((mime === 'image/jpeg' || /\.jpe?g$/iu.test(name)) && !starts(255, 216, 255))
	)
		return 'error.ws.document_type';
	return null;
}

/** A document stays attached once even when it already belonged to both people. */
export function mergePartyTargets(
	targets: readonly AttachmentTarget[],
	keepId: PartyId,
	mergeId: PartyId,
): AttachmentTarget[] {
	const seen = new Set<string>();
	const result: AttachmentTarget[] = [];
	for (const target of targets) {
		const next: AttachmentTarget =
			target.kind === 'party' && target.id === mergeId ? { kind: 'party', id: keepId } : target;
		const key = next.kind + ':' + next.id;
		if (!seen.has(key)) result.push(next);
		seen.add(key);
	}
	return result;
}
