import type { UserId } from '@clinks/domain/ids';
import type { Comment, CommentTarget } from '@clinks/domain/tasks';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import type { Person } from './people.svelte.ts';
import { saveAndNotify, type NotificationSource } from '../notifications/after-save.ts';

type CommentsContext = NotificationSource &
	Pick<Workspace, 'changes' | 'run'> & {
		readonly api: Pick<Workspace['api'], 'commentsFor' | 'notify'>;
		readonly session: Pick<Workspace['session'], 'user'>;
	};

/** Finds `@Name` mentions of known people in a comment. */
export function mentionedPeople(body: string, people: readonly Person[]): UserId[] {
	return people.filter((person) => body.includes(`@${person.name}`)).map((person) => person.id);
}

/** Comments on one record, with @mentions that notify the people named. */
export class CommentThreadModel {
	readonly resource: Resource<Comment[]>;
	draft = $state('');
	busy = $state(false);
	#workspace: CommentsContext;
	#target: CommentTarget;
	#label: string;
	#path: string;

	constructor(workspace: CommentsContext, target: CommentTarget, context: { label: string; path: string }) {
		this.#workspace = workspace;
		this.#target = target;
		this.#label = context.label;
		this.#path = context.path;
		this.resource = new Resource(workspace.changes, ['comments'], async () =>
			(
				await workspace.api
					.commentsFor(target.kind)
					.list((row) => row.target.kind === target.kind && row.target.id === target.id)
			).sort((left, right) => left.createdAt.localeCompare(right.createdAt)),
		);
	}

	async post(people: readonly Person[]) {
		const body = this.draft.trim();
		if (!body || this.busy) return;
		const author = this.#workspace.session.user;
		if (!author) return;
		const mentions = mentionedPeople(body, people);
		this.busy = true;
		try {
			const created = await this.#workspace.run(() =>
				saveAndNotify(
					this.#workspace,
					() =>
						this.#workspace.api
							.commentsFor(this.#target.kind)
							.create({ target: this.#target, authorId: author.id, body, mentions }),
					() => ({
						recipients: mentions,
						kind: 'mention',
						message: {
							key: 'ui.ws.notification.mentioned',
							params: { name: `${author.firstName} ${author.lastName}`, target: this.#label },
						},
						href: this.#path,
					}),
				),
			);
			if (created && this.draft.trim() === body) this.draft = '';
		} finally {
			this.busy = false;
		}
	}

	async remove(comment: Comment) {
		const api = this.#workspace.api.commentsFor(this.#target.kind);
		await this.#workspace.run(() => api.remove(comment.id), {
			success: 'ui.ws.comments.deleted',
			undo: () => api.restore(comment),
		});
	}
}
