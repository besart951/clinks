import type { AppointmentId, CommentId, InvoiceId, PartyId, TaskId, UserId } from '../shared/ids.ts';
import type { CalendarDate, TenantOwned } from '../shared/records.ts';

// Tasks and the comments on tasks and other records.

export const taskStatuses = ['backlog', 'todo', 'in_progress', 'review', 'done'] as const;

export type TaskStatus = (typeof taskStatuses)[number];

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export type Task = TenantOwned<TaskId> & {
	reportVisitId?: AppointmentId | null;
	reportRecipientId?: UserId | null;
	title: string;
	description: string;
	status: TaskStatus;
	priority: TaskPriority;
	assigneeIds: UserId[];
	dueDate: CalendarDate | null;
	labels: string[];
	order: number;
	partyId: PartyId | null;
	checklist: { text: string; done: boolean }[];
};

export type CommentTarget =
	{ kind: 'task'; id: TaskId } | { kind: 'party'; id: PartyId } | { kind: 'invoice'; id: InvoiceId };

export type Comment = TenantOwned<CommentId> & {
	target: CommentTarget;
	authorId: UserId;
	body: string;
	mentions: UserId[];
};
