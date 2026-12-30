import { taskStatuses } from '@clinks/domain/tasks';
import { z } from 'zod';
import { appointmentSchema } from '../forms/calendar.ts';
import { taskSchema } from '../forms/planner.ts';
import { date, id, ids, text } from './fields.ts';

export const calendarSchemas = {
	appointments: appointmentSchema,
};
export const plannerSchemas = {
	tasks: taskSchema.extend({
		description: text,
		status: z.enum(taskStatuses),
		priority: z.enum(['low', 'medium', 'high', 'urgent']),
		assigneeIds: ids,
		dueDate: date.nullable(),
		labels: z.array(text),
		order: z.int(),
		partyId: id.nullable(),
		checklist: z.array(z.object({ text, done: z.boolean() })),
	}),
};
