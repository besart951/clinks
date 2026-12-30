import { text, type Column, type SyncedTable } from './columns.ts';

const commentColumns = [
	{ column: 'target', field: 'target', type: 'json' },
	{ column: 'author_id', field: 'authorId', type: 'uuid', references: 'users' },
	text('body', 'body'),
	{ column: 'mentions', field: 'mentions', type: 'json' },
] as const satisfies readonly Column[];

export const commentTables = {
	contact_comments: { read: 'contacts.read', write: 'contacts.read', audit: null, columns: commentColumns },
	task_comments: { read: 'planner.read', write: 'planner.read', audit: null, columns: commentColumns },
	invoice_comments: { read: 'finance.read', write: 'finance.read', audit: null, columns: commentColumns },
} as const satisfies Record<string, SyncedTable>;

export const notificationTables = {
	notifications: {
		read: null,
		write: null,
		audit: null,
		columns: [
			{ column: 'user_id', field: 'userId', type: 'uuid', references: 'users' },
			text('kind', 'kind'),
			{ column: 'message', field: 'message', type: 'json' },
			text('href', 'href'),
			{ column: 'is_read', field: 'read', type: 'boolean' },
		],
	},
} as const satisfies Record<string, SyncedTable>;
