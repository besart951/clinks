import type { Folder, StoredDocument } from '@clinks/domain/documents';
import { FolderHierarchy, folderUsage } from '@clinks/domain/folders';
import type { CommittedVersion, DocumentVersion } from '../../data/documents/files.ts';
import { loadPartyViews, partyTableNames, type PartyView, type PartyReader } from '../../data/parties/directory.ts';
import type { ListQueries } from '../../data/workspace-api.ts';
import type { Workspace } from '../../workspace-context.ts';
import { Resource } from '../../state/resource.svelte.ts';
import { sessionScope, type ScopedSource } from '../../data/session-scope.ts';
import { ConfirmedVersions } from './confirmed-versions.ts';
import type { Capacity } from './upload-batch.ts';

type CatalogSource = ScopedSource &
	PartyReader &
	Pick<Workspace, 'changes'> & {
		readonly api: ListQueries<'folders' | 'documents'>;
		readonly documentFiles: Pick<Workspace['documentFiles'], 'usage'>;
	};

export function documentIndex(folders: readonly Folder[], documents: StoredDocument[], contacts: PartyView[]) {
	const sorted = folders.toSorted((left, right) => left.name.localeCompare(right.name, 'de'));
	return {
		folders: sorted,
		tree: new FolderHierarchy(sorted),
		documents,
		contacts,
		usage: folderUsage(sorted, documents),
	};
}
export type DocumentsData = ReturnType<typeof documentIndex>;

/** Capacity is remote. A slow usage query must never delay the local catalog. */
export class DocumentCatalog {
	readonly resource: Resource<DocumentsData>;
	readonly capacity: Resource<Capacity | undefined>;
	readonly #versions = new ConfirmedVersions();
	readonly #active: () => boolean;

	constructor(source: CatalogSource, refresh: (data: DocumentsData) => Promise<void>) {
		const scope = sessionScope(source);
		this.#active = scope.active;
		this.capacity = new Resource(source.changes, ['documents'], async () => {
			scope.check();
			const result = await source.documentFiles.usage?.();
			scope.check();
			return result;
		});
		let revision = 0;
		this.resource = new Resource(source.changes, ['folders', 'documents', ...partyTableNames], async () => {
			scope.check();
			const load = ++revision;
			const [folders, documents, contacts] = await Promise.all([
				source.api.folders.list(),
				source.api.documents.list(),
				source.session.can('contacts.read') ? loadPartyViews(source) : Promise.resolve([]),
			]);
			scope.check();
			// Only the newest request may advance acknowledged versions or offline retention.
			if (load !== revision) return documentIndex(folders, documents, contacts);
			const data = documentIndex(folders, this.#versions.apply(documents), contacts);
			void refresh(data);
			return data;
		});
	}

	readonly versionCommitted = async (
		doc: StoredDocument,
		next: CommittedVersion,
		previous: readonly DocumentVersion[],
	) => {
		if (!this.#active()) return;
		this.#versions.confirm(doc, next, previous);
		await this.resource.reload(true);
	};
}
