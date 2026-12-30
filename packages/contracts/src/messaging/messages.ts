import { z } from 'zod';

export const messageHistory = z.object({
	beforeId: z.uuid().optional(),
	channel: z.enum(['team', 'direct', 'visit']).optional(),
	recipientId: z.uuid().optional(),
	appointmentId: z.uuid().optional(),
});
export type MessageHistory = z.infer<typeof messageHistory>;
export const messageInput = z.object({
	id: z.uuidv7(),
	body: z.string().trim().min(1).max(4000),
	recipientId: z.uuid().nullable(),
	appointmentId: z.uuid().nullable(),
});
export const teamMessage = messageInput.extend({
	authorId: z.uuid(),
	author: z.string(),
	createdAt: z.iso.datetime(),
	read: z.boolean(),
});
export type TeamMessage = z.infer<typeof teamMessage>;
export type MessageInput = z.infer<typeof messageInput>;
