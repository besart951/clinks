import type { UserId } from '@clinks/domain/ids';
import type { AppNotification, NotificationKind } from '@clinks/domain/activity';
import type { CommentTarget } from '@clinks/domain/tasks';
import type { RequestContext } from '../repository.ts';
import type { RepositoryFactory } from '../workspace-tables.ts';

export function activityCollections(
	repository: RepositoryFactory,
	context: Pick<RequestContext, 'tenantId' | 'actorId'>,
) {
	const notifications = repository('notifications', (row) => row.userId === context.actorId());
	const comments = {
		party: repository('contact_comments', (row) => row.target.kind === 'party'),
		invoice: repository('invoice_comments', (row) => row.target.kind === 'invoice'),
		task: repository('task_comments', (row) => row.target.kind === 'task'),
	};
	return {
		notifications,
		commentsFor(kind: CommentTarget['kind']) {
			return comments[kind];
		},
		async notify(
			userIds: readonly UserId[],
			kind: NotificationKind,
			message: AppNotification['message'],
			href: string,
		): Promise<void> {
			// A batch can outlive a sign-out or a workspace switch between two writes.
			const tenant = context.tenantId();
			const actor = context.actorId();
			if (!tenant || !actor) return;
			for (const userId of new Set(userIds)) {
				if (actor !== context.actorId() || tenant !== context.tenantId()) return;
				if (userId !== actor) await notifications.create({ userId, kind, message, href, read: false });
			}
		},
	} as const;
}
