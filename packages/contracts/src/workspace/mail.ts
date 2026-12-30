import { campaignStatuses, mailDeliveryStatuses, mailFolders } from '@clinks/domain/mail';
import { z } from 'zod';
import { campaignSchema, mailSchema, templateSchema } from '../forms/mail.ts';
import { count, id, text, timestamp } from './fields.ts';

export const mailSchemas = {
	mails: mailSchema.safeExtend({
		folder: z.enum(mailFolders),
		from: text,
		fromName: text,
		body: text,
		sentAt: timestamp,
		read: z.boolean(),
		starred: z.boolean(),
		partyId: id.nullable(),
		// Set by the server; clients do not send them (sync ignores them on upload).
		messageId: text.nullable().optional(),
		delivery: z.enum(mailDeliveryStatuses).nullable().optional(),
	}),
	templates: templateSchema.extend({ body: text }),
	campaigns: campaignSchema.extend({
		subject: text,
		previewText: text,
		body: text,
		audienceLabels: z.array(id).max(20),
		// Set by the server (POST /mail/campaigns/{id}/…); sync ignores them on upload.
		status: z.enum(campaignStatuses).optional(),
		scheduledAt: timestamp.nullable().optional(),
		sentAt: timestamp.nullable().optional(),
		approvedBy: id.nullable().optional(),
		submittedBy: id.nullable().optional(),
		stats: z.object({ recipients: count, sent: count, bounced: count, unsubscribes: count }).optional(),
	}),
};
