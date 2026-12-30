import type { FolderId, DocumentId } from '@clinks/domain/ids';
import type { StoredDocument } from '@clinks/domain/documents';
import { ApiError } from '../../data/api-error.ts';
import type { PartyView } from '../../data/parties/directory.ts';
import { sessionScope, type ScopedSource } from '../../data/session-scope.ts';
import type { Workspace } from '../../workspace-context.ts';

type DocumentActionsContext = Pick<Workspace, 'run'> &
	ScopedSource & {
		readonly api: { readonly documents: Pick<Workspace['api']['documents'], 'get' | 'update' | 'remove' | 'restore'> };
		readonly documentFiles: Pick<Workspace['documentFiles'], 'rememberRemoved' | 'forgetRemoved'>;
	};
type Move = { id: DocumentId; before: FolderId | null; after: FolderId | null };

export class DocumentActions {
	readonly #scope: ReturnType<typeof sessionScope>;
	constructor(private readonly workspace: DocumentActionsContext) {
		this.#scope = sessionScope(workspace);
	}

	#check(documents: readonly StoredDocument[]) {
		this.#scope.check();
		if (documents.some((document) => document.tenantId !== this.#scope.tenantId))
			throw new ApiError('unauthorized', this.workspace.t('error.unauthorized'));
	}

	async rename(document: StoredDocument, name: string) {
		return this.workspace.run(
			() => {
				this.#check([document]);
				return this.workspace.api.documents.update(document.id, document.revision, { name: name.trim() });
			},
			{ success: 'ui.ws.documents.renamed' },
		);
	}

	/** Check every destination before undoing any move. Subsequent edits to file names
	 * or links survive. A more recent choice of folder belongs to the other editor. */
	async #undoMoves(moves: readonly Move[]) {
		const api = this.workspace.api.documents;
		const updates = [];
		for (const move of moves) {
			this.#scope.check();
			const current = await api.get(move.id);
			if (current.folderId !== move.after) throw new ApiError('conflict', this.workspace.t('error.conflict'));
			updates.push({ ...move, revision: current.revision });
		}
		for (const { id, revision, before } of updates) {
			this.#scope.check();
			await api.update(id, revision, { folderId: before });
		}
	}

	async moveAll(documents: StoredDocument[], folderId: FolderId | null) {
		const api = this.workspace.api.documents;
		const moving = documents.filter((document) => document.folderId !== folderId);
		if (moving.length === 0) return null;
		return this.workspace.run(
			async () => {
				this.#check(moving);
				const moves: Move[] = [];
				for (const { id, revision, folderId: before } of moving) {
					const saved = await api.update(id, revision, { folderId });
					this.#scope.check();
					moves.push({ id, before, after: saved.folderId });
				}
				return moves;
			},
			{
				success: moving.length > 1 ? 'ui.ws.documents.moved_many' : 'ui.ws.documents.moved',
				successParams: { count: moving.length },
				undo: (moves) => this.#undoMoves(moves),
			},
		);
	}

	async link(document: StoredDocument, contact: Pick<PartyView, 'id'>) {
		if (document.targets.some((target) => target.kind === 'party' && target.id === contact.id)) return;
		return this.workspace.run(
			() => {
				this.#check([document]);
				return this.workspace.api.documents.update(document.id, document.revision, {
					targets: [...document.targets, { kind: 'party', id: contact.id }],
				});
			},
			{ success: 'ui.ws.documents.linked' },
		);
	}

	async remove(documents: StoredDocument[]) {
		const api = this.workspace.api.documents;
		const removable = documents.filter((document) => !document.locked);
		if (removable.length === 0) return;
		await this.workspace.run(
			async () => {
				this.#check(removable);
				for (const document of removable) {
					await api.remove(document.id);
					this.#scope.check();
					this.workspace.documentFiles.rememberRemoved(document);
				}
			},
			{
				success: removable.length > 1 ? 'ui.ws.documents.deleted_many' : 'ui.ws.documents.deleted',
				successParams: { name: removable[0].name, count: removable.length },
				undo: async () => {
					this.#check(removable);
					for (const document of removable) {
						await api.restore(document);
						this.#scope.check();
						this.workspace.documentFiles.forgetRemoved(document.id);
					}
				},
			},
		);
	}
}
