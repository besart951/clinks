import { text, type SyncedTable } from './columns.ts';

export const plannerTables = {
	tasks: {
		read: 'planner.read',
		write: 'planner.write',
		audit: 'task',
		columns: [
			{
				column: 'report_visit_id',
				field: 'reportVisitId',
				type: 'uuid',
				nullable: true,
				optional: true,
				serverSet: true,
			},
			{
				column: 'report_recipient_id',
				field: 'reportRecipientId',
				type: 'uuid',
				nullable: true,
				optional: true,
				serverSet: true,
			},
			text('title', 'title'),
			text('description', 'description'),
			text('status', 'status'),
			text('priority', 'priority'),
			{ column: 'assignee_ids', field: 'assigneeIds', type: 'json' },
			{ column: 'due_date', field: 'dueDate', type: 'date', nullable: true },
			{ column: 'labels', field: 'labels', type: 'json' },
			{ column: 'sort_order', field: 'order', type: 'integer' },
			{ column: 'party_id', field: 'partyId', type: 'uuid', nullable: true, references: 'parties' },
			{ column: 'checklist', field: 'checklist', type: 'json' },
		],
	},
} as const satisfies Record<string, SyncedTable>;
