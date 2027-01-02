// Generated from src/tables.ts by `pnpm --filter @clinks/sync-schema generate`. DO NOT EDIT.
import { column, Schema, Table } from '@powersync/common';

export const parties = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		kind: column.text,
		display_name: column.text,
		language: column.text,
		notes: column.text,
		labels: column.text,
		newsletter_email: column.text,
		newsletter: column.text,
		newsletter_consent_at: column.text,
		reminders: column.integer,
		archived: column.integer,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const party_people = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		party_id: column.text,
		first_name: column.text,
		last_name: column.text,
		salutation: column.text,
		title: column.text,
		birthday: column.text,
		gender: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const party_organizations = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		party_id: column.text,
		name: column.text,
		legal_form: column.text,
		uid_number: column.text,
		vat_number: column.text,
		industry: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const party_employments = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		person_party_id: column.text,
		organization_party_id: column.text,
		role_title: column.text,
		department: column.text,
		start_date: column.text,
		end_date: column.text,
		is_primary: column.integer,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const party_contact_points = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		party_id: column.text,
		channel: column.text,
		context: column.text,
		employment_id: column.text,
		value: column.text,
		label: column.text,
		is_primary: column.integer,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const party_addresses = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		party_id: column.text,
		context: column.text,
		employment_id: column.text,
		street: column.text,
		house_number: column.text,
		zip: column.text,
		city: column.text,
		country: column.text,
		extra: column.text,
		label: column.text,
		is_primary: column.integer,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const party_roles = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		party_id: column.text,
		role: column.text,
		status: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const client_facets = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		party_id: column.text,
		status: column.text,
		ahv_number: column.text,
		insurance_number: column.text,
		billing_mode: column.text,
		care_level: column.text,
		klv_note: column.text,
		region: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const patient_facets = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		party_id: column.text,
		ahv_number: column.text,
		insurance_number: column.text,
		billing_mode: column.text,
		referral_note: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const employee_facets = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		party_id: column.text,
		user_id: column.text,
		employee_number: column.text,
		job_title: column.text,
		department: column.text,
		weekly_target_minutes: column.integer,
		active: column.integer,
		gln: column.text,
		zsr: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const finance_facets = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		party_id: column.text,
		debtor_number: column.text,
		creditor_number: column.text,
		iban: column.text,
		payment_term_days: column.integer,
		vat_number: column.text,
		billing_mode: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const referrer_facets = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		party_id: column.text,
		gln_number: column.text,
		zsr_number: column.text,
		specialty: column.text,
		institution: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const party_links = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		party_id: column.text,
		linked_party_id: column.text,
		kind: column.text,
		role: column.text,
		note: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const appointments = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		visit_origin: column.text,
		reserve_state: column.text,
		booking_source: column.text,
		booking_type_id: column.text,
		booking_approval_status: column.text,
		title: column.text,
		kind: column.text,
		status: column.text,
		party_id: column.text,
		assignee_id: column.text,
		starts_at: column.text,
		ends_at: column.text,
		location: column.text,
		notes: column.text,
		series_id: column.text,
		service: column.text,
		preferred_times: column.text,
		duration_only: column.integer,
		arrival_window: column.text,
		billed_invoice_id: column.text,
		reminded_at: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const folders = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		name: column.text,
		parent_id: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const documents = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		name: column.text,
		folder_id: column.text,
		mime_type: column.text,
		size: column.integer,
		data_url: column.text,
		targets: column.text,
		uploaded_by: column.text,
		locked: column.integer,
		search_text: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const invoices = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		number: column.text,
		kind: column.text,
		party_id: column.text,
		issue_date: column.text,
		due_date: column.text,
		status: column.text,
		lines: column.text,
		payments: column.text,
		reminder_level: column.integer,
		reminders: column.text,
		notes: column.text,
		appointment_ids: column.text,
		service_from: column.text,
		service_to: column.text,
		document_id: column.text,
		pdf_sha256: column.text,
		physio_case: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const physio_tariff_settings = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		canton: column.text,
		gln: column.text,
		zsr: column.text,
		point_values: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const expenses = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		date: column.text,
		description: column.text,
		supplier: column.text,
		category: column.text,
		amount: column.integer,
		vat_rate: column.integer,
		receipt_id: column.text,
		status: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const tasks = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		report_visit_id: column.text,
		report_recipient_id: column.text,
		title: column.text,
		description: column.text,
		status: column.text,
		priority: column.text,
		assignee_ids: column.text,
		due_date: column.text,
		labels: column.text,
		sort_order: column.integer,
		party_id: column.text,
		checklist: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const contact_label_groups = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		name: column.text,
		multiple: column.integer,
		role: column.text,
		position: column.integer,
		archived: column.integer,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const contact_labels = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		group_id: column.text,
		name: column.text,
		color: column.text,
		role: column.text,
		position: column.integer,
		archived: column.integer,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const contact_comments = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		target: column.text,
		author_id: column.text,
		body: column.text,
		mentions: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const task_comments = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		target: column.text,
		author_id: column.text,
		body: column.text,
		mentions: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const invoice_comments = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		target: column.text,
		author_id: column.text,
		body: column.text,
		mentions: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const mails = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		folder: column.text,
		sender: column.text,
		from_name: column.text,
		recipients: column.text,
		subject: column.text,
		body: column.text,
		sent_at: column.text,
		is_read: column.integer,
		starred: column.integer,
		snoozed_until: column.text,
		party_id: column.text,
		message_id: column.text,
		delivery: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const templates = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		name: column.text,
		subject: column.text,
		body: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const campaigns = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		name: column.text,
		subject: column.text,
		preview_text: column.text,
		body: column.text,
		audience_labels: column.text,
		status: column.text,
		scheduled_at: column.text,
		sent_at: column.text,
		approved_by: column.text,
		submitted_by: column.text,
		stats: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const prescriptions = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		party_id: column.text,
		doctor: column.text,
		diagnosis: column.text,
		tariff: column.text,
		sessions_prescribed: column.integer,
		issued_on: column.text,
		valid_until: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const physio_notes = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		kind: column.text,
		party_id: column.text,
		appointment_id: column.text,
		date: column.text,
		author_id: column.text,
		subjective: column.text,
		objective: column.text,
		assessment: column.text,
		plan: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const spitex_notes = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		kind: column.text,
		party_id: column.text,
		appointment_id: column.text,
		date: column.text,
		author_id: column.text,
		subjective: column.text,
		objective: column.text,
		assessment: column.text,
		plan: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const time_entries = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		user_id: column.text,
		appointment_id: column.text,
		date: column.text,
		minutes: column.integer,
		description: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const work_time_blocks = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		user_id: column.text,
		date: column.text,
		starts_at: column.text,
		ends_at: column.text,
		kind: column.text,
		note: column.text,
		start_lat: column.real,
		start_lng: column.real,
		start_accuracy_m: column.integer,
		end_lat: column.real,
		end_lng: column.real,
		end_accuracy_m: column.integer,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const work_time_days = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		user_id: column.text,
		date: column.text,
		kind: column.text,
		half: column.integer,
		vacation_request_id: column.text,
		note: column.text,
		extras: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const work_time_weeks = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		user_id: column.text,
		week_start: column.text,
		status: column.text,
		decided_by: column.text,
		decided_at: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const employee_target_times = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		user_id: column.text,
		valid_from: column.text,
		weekly_target_minutes: column.integer,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const vacation_requests = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		user_id: column.text,
		starts_on: column.text,
		ends_on: column.text,
		starts_pm: column.integer,
		ends_am: column.integer,
		note: column.text,
		status: column.text,
		reason: column.text,
		decided_by: column.text,
		decided_at: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const work_time_accounts = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		user_id: column.text,
		year: column.integer,
		employed_from: column.text,
		employed_until: column.text,
		vacation_tenths: column.integer,
		carryover_vacation_tenths: column.integer,
		carryover_minutes: column.integer,
		starts_on: column.text,
		canton: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const care_orders = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		party_id: column.text,
		doctor: column.text,
		referrer_party_id: column.text,
		diagnoses: column.text,
		valid_from: column.text,
		valid_until: column.text,
		assessed_on: column.text,
		items: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const visit_services = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		appointment_id: column.text,
		party_id: column.text,
		user_id: column.text,
		category: column.text,
		activity: column.text,
		minutes: column.integer,
		outside_order: column.integer,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const care_months = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		party_id: column.text,
		month: column.text,
		reason: column.text,
		released_by: column.text,
		released_at: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const care_goals = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		party_id: column.text,
		title: column.text,
		measures: column.text,
		status: column.text,
		note: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const medications = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		party_id: column.text,
		name: column.text,
		form: column.text,
		dose_morning: column.text,
		dose_noon: column.text,
		dose_evening: column.text,
		dose_night: column.text,
		as_needed: column.text,
		handling: column.text,
		prescribed_by: column.text,
		valid_from: column.text,
		stopped_on: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const vital_limits = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		party_id: column.text,
		limits: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const vital_signs = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		party_id: column.text,
		appointment_id: column.text,
		measured_at: column.text,
		measured_by: column.text,
		systolic: column.integer,
		diastolic: column.integer,
		pulse: column.integer,
		weight_grams: column.integer,
		temperature_tenths: column.integer,
		glucose_tenths: column.integer,
		spo2: column.integer,
		note: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const wounds = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		party_id: column.text,
		location: column.text,
		kind: column.text,
		since: column.text,
		healed_on: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const wound_entries = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		wound_id: column.text,
		party_id: column.text,
		appointment_id: column.text,
		recorded_at: column.text,
		recorded_by: column.text,
		length_mm: column.integer,
		width_mm: column.integer,
		condition: column.text,
		material: column.text,
		change_every_days: column.integer,
		photo_document_id: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const spitex_visit_needs = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		party_id: column.text,
		service: column.text,
		retired: column.integer,
		title: column.text,
		notes: column.text,
		starts_on: column.text,
		ends_on: column.text,
		weekdays: column.text,
		interval_days: column.integer,
		interval_weeks: column.integer,
		weekly_plan: column.text,
		visit_rules: column.text,
		start_time: column.text,
		duration_minutes: column.integer,
		duration_only: column.integer,
		arrival_window: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const spitex_week_releases = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		week_start: column.text,
		released_by: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const notifications = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		user_id: column.text,
		kind: column.text,
		message: column.text,
		href: column.text,
		is_read: column.integer,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const booking_settings = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		enabled: column.integer,
		slug: column.text,
		public_token: column.text,
		approval_mode: column.text,
		slot_step_minutes: column.integer,
		min_notice_minutes: column.integer,
		max_horizon_days: column.integer,
		cancellation_cutoff_hours: column.integer,
		require_birthday: column.integer,
		canton: column.text,
		auto_block_canton_holidays: column.integer,
		public_phone: column.text,
		intro_text: column.text,
		cancellation_policy_text: column.text,
		privacy_policy_url: column.text,
		default_contract_template_id: column.text,
		max_open_bookings_per_email: column.integer,
		notify_emails: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const booking_types = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		name: column.text,
		description: column.text,
		service: column.text,
		duration_minutes: column.integer,
		buffer_before_minutes: column.integer,
		buffer_after_minutes: column.integer,
		color: column.text,
		online_bookable: column.integer,
		allow_series: column.integer,
		max_series_count: column.integer,
		position: column.integer,
		archived: column.integer,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const booking_type_assignees = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		booking_type_id: column.text,
		user_id: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const availability_rules = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		user_id: column.text,
		weekday: column.integer,
		start_minute: column.integer,
		end_minute: column.integer,
		valid_from: column.text,
		valid_until: column.text,
		bookable_online: column.integer,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const availability_overrides = new Table(
	{
		tenant_id: column.text,
		revision: column.integer,
		created_at: column.text,
		updated_at: column.text,
		user_id: column.text,
		kind: column.text,
		starts_on: column.text,
		ends_on: column.text,
		start_minute: column.integer,
		end_minute: column.integer,
		label: column.text,
	},
	{ indexes: { tenant: ['tenant_id'] } },
);

export const sync_access = new Table({
	tenant_id: column.text,
	read_permissions: column.text,
});

export const audit = new Table({
	tenant_id: column.text,
	actor_id: column.text,
	action: column.text,
	target: column.text,
	created_at: column.text,
});

export const users = new Table({
	first_name: column.text,
	last_name: column.text,
	email: column.text,
	avatar_color: column.text,
});

export const memberships = new Table({
	tenant_id: column.text,
	user_id: column.text,
	job_title: column.text,
});

export const visit_parties = new Table({
	tenant_id: column.text,
	kind: column.text,
	display_name: column.text,
});

export const visit_party_addresses = new Table({
	tenant_id: column.text,
	party_id: column.text,
	context: column.text,
	street: column.text,
	house_number: column.text,
	zip: column.text,
	city: column.text,
	country: column.text,
	extra: column.text,
	is_primary: column.integer,
});

export const visit_party_contact_points = new Table({
	tenant_id: column.text,
	party_id: column.text,
	channel: column.text,
	context: column.text,
	value: column.text,
	is_primary: column.integer,
});

export const visit_links = new Table({
	tenant_id: column.text,
	party_id: column.text,
	linked_party_id: column.text,
	kind: column.text,
});

export const visit_link_parties = new Table({
	tenant_id: column.text,
	kind: column.text,
	display_name: column.text,
});

export const visit_link_contact_points = new Table({
	tenant_id: column.text,
	party_id: column.text,
	channel: column.text,
	context: column.text,
	value: column.text,
	is_primary: column.integer,
});

export const powerSyncSchema = new Schema({ parties, party_people, party_organizations, party_employments, party_contact_points, party_addresses, party_roles, client_facets, patient_facets, employee_facets, finance_facets, referrer_facets, party_links, appointments, folders, documents, invoices, physio_tariff_settings, expenses, tasks, contact_label_groups, contact_labels, contact_comments, task_comments, invoice_comments, mails, templates, campaigns, prescriptions, physio_notes, spitex_notes, time_entries, work_time_blocks, work_time_days, work_time_weeks, employee_target_times, vacation_requests, work_time_accounts, care_orders, visit_services, care_months, care_goals, medications, vital_limits, vital_signs, wounds, wound_entries, spitex_visit_needs, spitex_week_releases, notifications, booking_settings, booking_types, booking_type_assignees, availability_rules, availability_overrides, sync_access, audit, users, memberships, visit_parties, visit_party_addresses, visit_party_contact_points, visit_links, visit_link_parties, visit_link_contact_points });
