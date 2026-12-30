import type { Draft } from '@clinks/contracts/repository';
import type { Task } from '@clinks/domain/tasks';
import type { Workspace } from '../../workspace-context.ts';
import { saveAndNotify, type NotificationSource } from '../notifications/after-save.ts';

type TaskSubmission = NotificationSource & {
	readonly api: { tasks: Pick<Workspace['api']['tasks'], 'create' | 'update'> };
};

export function saveTask(source: TaskSubmission, original: Task | null, draft: Draft<Task>, offline: boolean) {
	const { tasks } = source.api;
	return saveAndNotify(
		source,
		() => (original ? tasks.update(original.id, original.revision, draft) : tasks.create(draft)),
		(saved) => ({
			recipients: saved.assigneeIds.filter((id) => !original?.assigneeIds.includes(id)),
			kind: 'assignment',
			message: { key: 'ui.ws.notification.assigned', params: { target: saved.title } },
			href: `/planner/${saved.id}`,
		}),
		offline ? 'ui.ws.planner.saved_offline' : 'ui.ws.planner.saved',
	);
}
