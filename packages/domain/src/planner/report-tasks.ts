import type { CalendarDate } from '../shared/records.ts';

/** The recipient may only move their reminder. A deliberate completion is final. */
export function canMoveReportTask(before: string, after: string, fields: readonly string[]) {
	return (before !== 'done' || after === 'done') && fields.every((field) => field === 'status' || field === 'order');
}

type ReminderState = { status: string; reportRecipientId: string | null; dueDate: CalendarDate | null };
type Assignment = { recipient: string; dueDate: CalendarDate };

/** System closures clear the recipient so a reassignment can revive the same row. */
export function manuallyCompleted(task: ReminderState | undefined) {
	return task?.status === 'done' && task.reportRecipientId !== null;
}

export function reportTaskChange<Task extends ReminderState, Next extends Assignment>(
	task: Task | undefined,
	reminder: Next | null,
) {
	if (manuallyCompleted(task)) return null;
	if (!reminder) return task?.reportRecipientId ? ({ kind: 'completed', task, reminder: null } as const) : null;
	if (!task) return { kind: 'created', reminder } as const;
	if (task.reportRecipientId === reminder.recipient && task.dueDate === reminder.dueDate) return null;
	return { kind: 'reassigned', task, reminder } as const;
}
