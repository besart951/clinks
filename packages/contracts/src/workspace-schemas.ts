import { contactRoles } from '@clinks/domain/contact-roles';
import { labelColors } from '@clinks/domain/contact-labels';
import { contactLinkKinds } from '@clinks/domain/contact-links';
import { clientStatuses } from '@clinks/domain/client-status';
import { visitNeedDays } from '@clinks/domain/visit-needs';
import { z } from 'zod';
import {
	campaignStatuses,
	expenseCategories,
	invoiceStatuses,
	mailFolders,
	physioTariffs,
	taskStatuses,
} from '@clinks/domain/types';
import {
	appointmentSchema,
	campaignSchema,
	commentSchema,
	contactSchema,
	expenseSchema,
	folderSchema,
	invoiceSchema,
	mailSchema,
	noteSchema,
	prescriptionSchema,
	taskSchema,
	templateSchema,
} from './schemas.ts';

const id = z.uuid();
const ids = z.array(id);
const text = z.string();
const count = z.int().nonnegative();
const date = z.iso.date();
const timestamp = z.iso.datetime({ offset: true });
const attachment = z.object({ kind: z.enum(['contact', 'task', 'invoice', 'expense']), id });
export const maxDocumentBytes = 1_000_000;

function comment(kind: 'contact' | 'invoice' | 'task') {
	return commentSchema.extend({ target: z.object({ kind: z.literal(kind), id }), authorId: id, mentions: ids });
}

function note(kind: 'physio' | 'spitex') {
	return noteSchema.extend({
		kind: z.literal(kind),
		contactId: id,
		appointmentId: id.nullable(),
		date,
		authorId: id,
		subjective: text,
		objective: text,
		assessment: text,
		plan: text,
	});
}

/** Full records persisted by the workspace repositories, including fields outside the edit forms. */
export const workspaceSchemas = {
	contacts: contactSchema,
	appointments: appointmentSchema,
	folders: folderSchema.extend({ parentId: id.nullable() }),
	documents: z.object({
		name: text.min(1),
		folderId: id.nullable(),
		mimeType: text,
		size: count.max(maxDocumentBytes),
		dataUrl: z.union([
			text.startsWith('data:').max(4 * Math.ceil(maxDocumentBytes / 3) + 256),
			text.regex(/^version:[0-9a-f-]{36}$/u),
		]),
		targets: z.array(attachment),
		uploadedBy: id,
	}),
	invoices: invoiceSchema.extend({
		number: text,
		kind: z.enum(['invoice', 'credit_note']),
		contactId: id,
		issueDate: date,
		dueDate: date,
		status: z.enum(invoiceStatuses),
		payments: z.array(z.object({ date, amount: z.int().positive(), entryId: id.optional() })),
		// Set by the server when it sends a reminder; clients do not send them (sync ignores them on upload).
		reminderLevel: count.optional(),
		reminders: z
			.array(z.object({ level: count, date, dueDate: date, fee: count, documentId: id.nullable() }))
			.optional(),
		notes: text,
		appointmentIds: ids,
	}),
	expenses: expenseSchema.extend({
		date,
		supplier: text,
		category: z.enum(expenseCategories),
		receiptId: id.nullable(),
		status: z.enum(['open', 'booked']),
	}),
	tasks: taskSchema.extend({
		description: text,
		status: z.enum(taskStatuses),
		priority: z.enum(['low', 'medium', 'high', 'urgent']),
		assigneeIds: ids,
		dueDate: date.nullable(),
		labels: z.array(text),
		order: z.int(),
		contactId: id.nullable(),
		checklist: z.array(z.object({ text, done: z.boolean() })),
	}),
	contact_comments: comment('contact'),
	task_comments: comment('task'),
	invoice_comments: comment('invoice'),
	mails: mailSchema.safeExtend({
		folder: z.enum(mailFolders),
		from: text,
		fromName: text,
		body: text,
		sentAt: timestamp,
		read: z.boolean(),
		starred: z.boolean(),
		contactId: id.nullable(),
		// Set by the server; clients do not send them (sync ignores them on upload).
		messageId: text.nullable().optional(),
		delivery: z.enum(['queued', 'sent', 'bounced', 'failed', 'suppressed']).nullable().optional(),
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
	prescriptions: prescriptionSchema.extend({
		contactId: id,
		tariff: z.enum(physioTariffs),
		issuedOn: date,
		validUntil: date,
	}),
	physio_notes: note('physio'),
	spitex_notes: note('spitex'),
	time_entries: z.object({
		userId: id,
		appointmentId: id.nullable(),
		date,
		minutes: z.int().positive(),
		description: text,
	}),
	spitex_visit_needs: z
		.object({
			contactId: id,
			title: text.trim().min(1).max(200),
			notes: text.max(4000),
			startsOn: date,
			endsOn: date,
			weekdays: z.array(z.int().min(1).max(7)).min(1).max(7),
			startTime: text.regex(/^([01]\d|2[0-3]):[0-5]\d$/),
			durationMinutes: z.int().min(1).max(1440),
			arrivalWindow: z
				.object({ from: text.regex(/^([01]\d|2[0-3]):[0-5]\d$/), to: text.regex(/^([01]\d|2[0-3]):[0-5]\d$/) })
				.nullish(),
		})
		.refine(
			(v) =>
				visitNeedDays(v).length > 0 &&
				(!v.arrivalWindow || (v.arrivalWindow.from <= v.startTime && v.startTime <= v.arrivalWindow.to)),
		),
	contact_roles: z
		.object({ contactId: id, role: z.enum(contactRoles), status: z.enum(clientStatuses).nullable().optional() })
		.refine((entry) => !entry.status || entry.role === 'client', { error: 'error.validation', path: ['status'] }),
	contact_links: z
		.object({
			contactId: id,
			linkedId: id,
			kind: z.enum(contactLinkKinds),
			role: z.enum(contactRoles).nullable(),
			note: text.max(200),
		})
		.refine((link) => link.contactId !== link.linkedId, { error: 'error.validation', path: ['linkedId'] }),
	contact_label_groups: z.object({
		name: text.trim().min(1).max(60),
		multiple: z.boolean(),
		role: z.enum(contactRoles).nullable(),
		position: count,
		archived: z.boolean(),
	}),
	contact_labels: z.object({
		groupId: id,
		name: text.trim().min(1).max(60),
		color: z.enum(labelColors),
		role: z.enum(contactRoles).nullable().optional(),
		position: count,
		archived: z.boolean(),
	}),
	spitex_week_releases: z.object({
		weekStart: date.refine((value) => new Date(`${value}T00:00:00Z`).getUTCDay() === 1, { error: 'error.validation' }),
		releasedBy: id,
	}),
	notifications: z.object({
		userId: id,
		kind: z.enum(['mention', 'assignment', 'invoice', 'appointment', 'plan', 'system']),
		message: z.object({ key: text.startsWith('ui.ws.notification.'), params: z.record(text, text) }),
		href: text.regex(/^\/(?![/\\])/),
		read: z.boolean(),
	}),
};
