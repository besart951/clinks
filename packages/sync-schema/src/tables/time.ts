import { text, type SyncedTable } from './columns.ts';

export const workTimeTables = {
	// Working time (Zeiterfassung). Rows are personal: the API keeps `user_id` to the caller unless they approve.
	work_time_blocks: {
		read: 'time.track',
		write: 'time.track',
		audit: null,
		columns: [
			{ column: 'user_id', field: 'userId', type: 'uuid', references: 'users' },
			{ column: 'date', field: 'date', type: 'date' },
			{ column: 'starts_at', field: 'startsAt', type: 'timestamp' },
			{ column: 'ends_at', field: 'endsAt', type: 'timestamp', nullable: true },
			text('kind', 'kind'),
			text('note', 'note'),
		],
	},
	work_time_days: {
		read: 'time.track',
		write: 'time.track',
		audit: null,
		columns: [
			{ column: 'user_id', field: 'userId', type: 'uuid', references: 'users' },
			{ column: 'date', field: 'date', type: 'date' },
			text('kind', 'kind'),
			{ column: 'half', field: 'half', type: 'boolean' },
			{
				column: 'vacation_request_id',
				field: 'vacationRequestId',
				type: 'uuid',
				optional: true,
				nullable: true,
				serverSet: true,
			},
			text('note', 'note'),
			{ column: 'extras', field: 'extras', type: 'json' },
		],
	},
	work_time_weeks: {
		read: 'time.track',
		write: 'time.track',
		audit: 'work_week',
		columns: [
			{ column: 'user_id', field: 'userId', type: 'uuid', references: 'users' },
			{ column: 'week_start', field: 'weekStart', type: 'date' },
			text('status', 'status'),
			{ column: 'decided_by', field: 'decidedBy', type: 'uuid', nullable: true, references: 'users', serverSet: true },
			{ column: 'decided_at', field: 'decidedAt', type: 'timestamp', nullable: true, serverSet: true },
		],
	},
	employee_target_times: {
		read: 'time.track',
		write: 'team.manage',
		audit: 'target_time',
		columns: [
			{ column: 'user_id', field: 'userId', type: 'uuid', references: 'users' },
			{ column: 'valid_from', field: 'validFrom', type: 'date' },
			{ column: 'weekly_target_minutes', field: 'weeklyTargetMinutes', type: 'integer' },
		],
	},
	vacation_requests: {
		read: 'time.track',
		write: 'time.track',
		audit: 'vacation_request',
		columns: [
			{ column: 'user_id', field: 'userId', type: 'uuid', references: 'users' },
			{ column: 'starts_on', field: 'startsOn', type: 'date' },
			{ column: 'ends_on', field: 'endsOn', type: 'date' },
			{ column: 'starts_pm', field: 'startsPm', type: 'boolean' },
			{ column: 'ends_am', field: 'endsAm', type: 'boolean' },
			text('note', 'note'),
			{ column: 'status', field: 'status', type: 'text', serverSet: true },
			{ column: 'reason', field: 'reason', type: 'text', serverSet: true },
			{ column: 'decided_by', field: 'decidedBy', type: 'uuid', nullable: true, references: 'users', serverSet: true },
			{ column: 'decided_at', field: 'decidedAt', type: 'timestamp', nullable: true, serverSet: true },
		],
	},
	work_time_accounts: {
		read: 'time.track',
		write: 'time.approve',
		audit: 'work_account',
		columns: [
			{ column: 'user_id', field: 'userId', type: 'uuid', references: 'users' },
			{ column: 'year', field: 'year', type: 'integer' },
			{ column: 'employed_from', field: 'employedFrom', type: 'date', nullable: true },
			{ column: 'employed_until', field: 'employedUntil', type: 'date', nullable: true },
			{ column: 'vacation_tenths', field: 'vacationTenths', type: 'integer' },
			{ column: 'carryover_vacation_tenths', field: 'carryoverVacationTenths', type: 'integer' },
			{ column: 'carryover_minutes', field: 'carryoverMinutes', type: 'integer' },
			{ column: 'starts_on', field: 'startsOn', type: 'date', nullable: true },
			{ column: 'canton', field: 'canton', type: 'text', nullable: true },
		],
	},
} as const satisfies Record<string, SyncedTable>;
