import { type Column } from './columns.ts';

/** Managed through the booking API so uploads cannot skip its permission, conflict and notification checks. */
export const bookingTables = {
	booking_settings: {
		columns: [
			{ column: 'enabled', field: 'enabled', type: 'boolean' },
			{ column: 'slug', field: 'slug', type: 'text', nullable: true },
			{ column: 'public_token', field: 'publicToken', type: 'text' },
			{ column: 'approval_mode', field: 'approvalMode', type: 'text' },
			{ column: 'slot_step_minutes', field: 'slotStepMinutes', type: 'integer' },
			{ column: 'min_notice_minutes', field: 'minNoticeMinutes', type: 'integer' },
			{ column: 'max_horizon_days', field: 'maxHorizonDays', type: 'integer' },
			{ column: 'cancellation_cutoff_hours', field: 'cancellationCutoffHours', type: 'integer' },
			{ column: 'require_birthday', field: 'requireBirthday', type: 'boolean' },
			{ column: 'canton', field: 'canton', type: 'text', nullable: true },
			{ column: 'auto_block_canton_holidays', field: 'autoBlockCantonHolidays', type: 'boolean' },
			{ column: 'public_phone', field: 'publicPhone', type: 'text' },
			{ column: 'intro_text', field: 'introText', type: 'text' },
			{ column: 'cancellation_policy_text', field: 'cancellationPolicyText', type: 'text' },
			{ column: 'privacy_policy_url', field: 'privacyPolicyUrl', type: 'text' },
			{ column: 'default_contract_template_id', field: 'defaultContractTemplateId', type: 'uuid', nullable: true },
			{ column: 'max_open_bookings_per_email', field: 'maxOpenBookingsPerEmail', type: 'integer' },
			{ column: 'notify_emails', field: 'notifyEmails', type: 'json' },
		],
	},
	booking_types: {
		columns: [
			{ column: 'name', field: 'name', type: 'text' },
			{ column: 'description', field: 'description', type: 'text' },
			{ column: 'service', field: 'service', type: 'text', nullable: true },
			{ column: 'duration_minutes', field: 'durationMinutes', type: 'integer' },
			{ column: 'buffer_before_minutes', field: 'bufferBeforeMinutes', type: 'integer' },
			{ column: 'buffer_after_minutes', field: 'bufferAfterMinutes', type: 'integer' },
			{ column: 'color', field: 'color', type: 'text' },
			{ column: 'online_bookable', field: 'onlineBookable', type: 'boolean' },
			{ column: 'allow_series', field: 'allowSeries', type: 'boolean' },
			{ column: 'max_series_count', field: 'maxSeriesCount', type: 'integer' },
			{ column: 'position', field: 'position', type: 'integer' },
			{ column: 'archived', field: 'archived', type: 'boolean' },
		],
	},
	booking_type_assignees: {
		columns: [
			{ column: 'booking_type_id', field: 'bookingTypeId', type: 'uuid' },
			{ column: 'user_id', field: 'userId', type: 'uuid' },
		],
	},
	availability_rules: {
		columns: [
			{ column: 'user_id', field: 'userId', type: 'uuid' },
			{ column: 'weekday', field: 'weekday', type: 'integer' },
			{ column: 'start_minute', field: 'startMinute', type: 'integer' },
			{ column: 'end_minute', field: 'endMinute', type: 'integer' },
			{ column: 'valid_from', field: 'validFrom', type: 'date', nullable: true },
			{ column: 'valid_until', field: 'validUntil', type: 'date', nullable: true },
			{ column: 'bookable_online', field: 'bookableOnline', type: 'boolean' },
		],
	},
	availability_overrides: {
		columns: [
			{ column: 'user_id', field: 'userId', type: 'uuid', nullable: true },
			{ column: 'kind', field: 'kind', type: 'text' },
			{ column: 'starts_on', field: 'startsOn', type: 'date' },
			{ column: 'ends_on', field: 'endsOn', type: 'date' },
			{ column: 'start_minute', field: 'startMinute', type: 'integer', nullable: true },
			{ column: 'end_minute', field: 'endMinute', type: 'integer', nullable: true },
			{ column: 'label', field: 'label', type: 'text' },
		],
	},
} as const satisfies Record<string, { columns: readonly Column[] }>;
