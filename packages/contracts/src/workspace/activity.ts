import { z } from 'zod';
import { commentSchema } from '../forms/planner.ts';
import { id, ids, text } from './fields.ts';

function comment(kind: 'party' | 'invoice' | 'task') {
	return commentSchema.extend({ target: z.object({ kind: z.literal(kind), id }), authorId: id, mentions: ids });
}

export const commentSchemas = {
	contact_comments: comment('party'),
	task_comments: comment('task'),
	invoice_comments: comment('invoice'),
};
export const notificationSchemas = {
	notifications: z.object({
		userId: id,
		kind: z.enum(['mention', 'assignment', 'invoice', 'appointment', 'plan', 'system']),
		message: z.object({ key: text.startsWith('ui.ws.notification.'), params: z.record(text, text) }),
		href: text.regex(/^\/(?![/\\])/),
		read: z.boolean(),
	}),
};
