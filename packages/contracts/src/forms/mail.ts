import { z } from 'zod';
import { required } from './fields.ts';

export const templateSchema = z.object({ name: required, subject: required }).loose();
export const mailSchema = z
	.object({ to: z.array(z.email({ error: 'error.ws.invalid_email' })), subject: z.string() })
	.loose()
	.superRefine((value, context) => {
		const draft = (value as { folder?: string }).folder === 'drafts';
		if (!draft && value.to.length === 0)
			context.addIssue({ code: 'custom', path: ['to'], message: 'error.ws.recipient_required' });
		if (!draft && !value.subject.trim())
			context.addIssue({ code: 'custom', path: ['subject'], message: 'error.ws.required' });
	});

export const campaignSchema = z.object({ name: required }).loose();
