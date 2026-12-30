import { text, type SyncedTable } from './columns.ts';

export const mailTables = {
	mails: {
		read: 'mail.read',
		write: 'mail.write',
		audit: 'mail',
		columns: [
			text('folder', 'folder'),
			text('sender', 'from'),
			text('from_name', 'fromName'),
			{ column: 'recipients', field: 'to', type: 'json' },
			text('subject', 'subject'),
			text('body', 'body'),
			{ column: 'sent_at', field: 'sentAt', type: 'timestamp' },
			{ column: 'is_read', field: 'read', type: 'boolean' },
			{ column: 'starred', field: 'starred', type: 'boolean' },
			{ column: 'snoozed_until', field: 'snoozedUntil', type: 'timestamp', nullable: true },
			{ column: 'party_id', field: 'partyId', type: 'uuid', nullable: true, references: 'parties' },
			{ column: 'message_id', field: 'messageId', type: 'text', nullable: true, serverSet: true },
			{ column: 'delivery', field: 'delivery', type: 'text', nullable: true, serverSet: true },
		],
	},
	templates: {
		read: 'mail.read',
		write: 'mail.write',
		audit: null,
		columns: [text('name', 'name'), text('subject', 'subject'), text('body', 'body')],
	},
	campaigns: {
		read: 'mail.read',
		write: 'mail.write',
		audit: 'campaign',
		columns: [
			text('name', 'name'),
			text('subject', 'subject'),
			text('preview_text', 'previewText'),
			text('body', 'body'),
			{ column: 'audience_labels', field: 'audienceLabels', type: 'json' },
			// The workflow and the numbers are set through /mail/campaigns/{id}/…, never by an upload.
			{ column: 'status', field: 'status', type: 'text', serverSet: true },
			{ column: 'scheduled_at', field: 'scheduledAt', type: 'timestamp', nullable: true, serverSet: true },
			{ column: 'sent_at', field: 'sentAt', type: 'timestamp', nullable: true, serverSet: true },
			{
				column: 'approved_by',
				field: 'approvedBy',
				type: 'uuid',
				nullable: true,
				references: 'users',
				serverSet: true,
			},
			{
				column: 'submitted_by',
				field: 'submittedBy',
				type: 'uuid',
				nullable: true,
				references: 'users',
				serverSet: true,
			},
			{ column: 'stats', field: 'stats', type: 'json', serverSet: true },
		],
	},
} as const satisfies Record<string, SyncedTable>;
