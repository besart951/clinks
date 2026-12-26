/**
 * The tables clients sync, in one place. Postgres (packages/db migrations), the PowerSync client schema
 * (generated from this file) and the API's write endpoint all follow it; a test checks the migration.
 *
 * Every table also has `id`, `tenant_id`, `revision`, `created_at` and `updated_at`, which only the server sets.
 */

/** How a value is stored: Postgres type on the server, SQLite type on the client. */
export type ColumnType = 'text' | 'uuid' | 'integer' | 'boolean' | 'json' | 'timestamp' | 'date';

export interface Column {
	/** snake_case name in Postgres and SQLite. */
	readonly column: string;
	/** camelCase name in the domain type. */
	readonly field: string;
	readonly type: ColumnType;
	readonly nullable?: boolean;
	/** Optional `?` domain field: stripped when `null` in SQLite; non-optional `| null` fields keep `null`. */
	readonly optional?: boolean;
	/** Another synced table this column points to; the API checks the target is in the same tenant. */
	readonly references?:
		| 'parties'
		| 'party_employments'
		| 'appointments'
		| 'folders'
		| 'documents'
		| 'invoices'
		| 'users'
		| 'contact_label_groups'
		| 'wounds';
	/** Set by the server only: synced down, but a client's value is ignored on upload. */
	readonly serverSet?: boolean;
}

export interface SyncedTable {
	readonly columns: readonly Column[];
	/** Permissions (from @clinks/domain) needed to read and to write the table. */
	readonly read: string | null;
	readonly write: string | null;
	/** The audit target kind for writes. */
	readonly audit: string | null;
}

const text = (column: string, field: string, nullable = false, optional = false): Column => ({
	column,
	field,
	type: 'text',
	nullable,
	optional,
});

const clinicalNoteColumns = [
	text('kind', 'kind'),
	{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
	{ column: 'appointment_id', field: 'appointmentId', type: 'uuid', nullable: true, references: 'appointments' },
	{ column: 'date', field: 'date', type: 'date' },
	{ column: 'author_id', field: 'authorId', type: 'uuid', references: 'users' },
	text('subjective', 'subjective'),
	text('objective', 'objective'),
	text('assessment', 'assessment'),
	text('plan', 'plan'),
] as const satisfies readonly Column[];

const commentColumns = [
	{ column: 'target', field: 'target', type: 'json' },
	{ column: 'author_id', field: 'authorId', type: 'uuid', references: 'users' },
	text('body', 'body'),
	{ column: 'mentions', field: 'mentions', type: 'json' },
] as const satisfies readonly Column[];

export const syncedTables = {
	parties: {
		read: 'contacts.read',
		write: 'contacts.write',
		audit: 'party',
		columns: [
			text('kind', 'kind'),
			text('display_name', 'displayName'),
			text('language', 'language', true),
			text('notes', 'notes'),
			{ column: 'labels', field: 'labels', type: 'json' },
			{
				column: 'newsletter_email',
				field: 'newsletterEmail',
				type: 'text',
				nullable: true,
				optional: true,
				serverSet: true,
			},
			{ column: 'newsletter', field: 'newsletter', type: 'text', nullable: true, optional: true, serverSet: true },
			{
				column: 'newsletter_consent_at',
				field: 'newsletterConsentAt',
				type: 'timestamp',
				nullable: true,
				serverSet: true,
			},
			{ column: 'reminders', field: 'reminders', type: 'boolean' },
			{ column: 'archived', field: 'archived', type: 'boolean' },
		],
	},
	party_people: {
		read: 'contacts.read',
		write: 'contacts.write',
		audit: null,
		columns: [
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			text('first_name', 'firstName'),
			text('last_name', 'lastName'),
			text('salutation', 'salutation'),
			text('title', 'title'),
			{ column: 'birthday', field: 'birthday', type: 'date', nullable: true },
			text('gender', 'gender'),
		],
	},
	party_organizations: {
		read: 'contacts.read',
		write: 'contacts.write',
		audit: null,
		columns: [
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			text('name', 'name'),
			text('legal_form', 'legalForm'),
			text('uid_number', 'uidNumber'),
			text('vat_number', 'vatNumber'),
			text('industry', 'industry'),
		],
	},
	party_employments: {
		read: 'contacts.read',
		write: 'contacts.write',
		audit: null,
		columns: [
			{ column: 'person_party_id', field: 'personPartyId', type: 'uuid', references: 'parties' },
			{ column: 'organization_party_id', field: 'organizationPartyId', type: 'uuid', references: 'parties' },
			text('role_title', 'roleTitle'),
			text('department', 'department'),
			{ column: 'start_date', field: 'startDate', type: 'date', nullable: true },
			{ column: 'end_date', field: 'endDate', type: 'date', nullable: true },
			{ column: 'is_primary', field: 'isPrimary', type: 'boolean' },
		],
	},
	party_contact_points: {
		read: 'contacts.read',
		write: 'contacts.write',
		audit: null,
		columns: [
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			text('channel', 'channel'),
			text('context', 'context'),
			{
				column: 'employment_id',
				field: 'employmentId',
				type: 'uuid',
				nullable: true,
				references: 'party_employments',
			},
			text('value', 'value'),
			text('label', 'label'),
			{ column: 'is_primary', field: 'isPrimary', type: 'boolean' },
		],
	},
	party_addresses: {
		read: 'contacts.read',
		write: 'contacts.write',
		audit: null,
		columns: [
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			text('context', 'context'),
			{
				column: 'employment_id',
				field: 'employmentId',
				type: 'uuid',
				nullable: true,
				references: 'party_employments',
			},
			text('street', 'street'),
			text('house_number', 'houseNumber'),
			text('zip', 'zip'),
			text('city', 'city'),
			text('country', 'country'),
			text('extra', 'extra'),
			{ column: 'label', field: 'label', type: 'text', optional: true, serverSet: true },
			{ column: 'is_primary', field: 'isPrimary', type: 'boolean' },
		],
	},
	/**
	 * Fixed roles of parties. Rows are filtered per role (module and read right, see `partyRoleAccess`) by RLS and
	 * the streams, and the API checks the role's write right on every write; `contacts.read` is only the floor.
	 */
	party_roles: {
		read: 'contacts.read',
		write: 'contacts.read',
		audit: 'party_role',
		columns: [
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			text('role', 'role'),
			text('status', 'status', true),
		],
	},
	client_facets: {
		read: 'spitex.read',
		write: 'spitex.write',
		audit: 'party_facet',
		columns: [
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			text('status', 'status'),
			text('ahv_number', 'ahvNumber'),
			text('insurance_number', 'insuranceNumber'),
			text('billing_mode', 'billingMode', true),
			text('care_level', 'careLevel'),
			text('klv_note', 'klvNote'),
			text('region', 'region'),
		],
	},
	patient_facets: {
		read: 'physio.read',
		write: 'physio.write',
		audit: 'party_facet',
		columns: [
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			text('ahv_number', 'ahvNumber'),
			text('insurance_number', 'insuranceNumber'),
			text('billing_mode', 'billingMode', true),
			text('referral_note', 'referralNote'),
		],
	},
	employee_facets: {
		read: 'contacts.read',
		write: 'team.manage',
		audit: 'party_facet',
		columns: [
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			{ column: 'user_id', field: 'userId', type: 'uuid', nullable: true, references: 'users' },
			text('employee_number', 'employeeNumber'),
			text('job_title', 'jobTitle'),
			text('department', 'department'),
			// Superseded by `employee_target_times` (a target per date); kept for clients that still send it.
			{ column: 'weekly_target_minutes', field: 'weeklyTargetMinutes', type: 'integer', nullable: true },
			{ column: 'active', field: 'active', type: 'boolean' },
			{ column: 'gln', field: 'gln', type: 'text', optional: true },
			{ column: 'zsr', field: 'zsr', type: 'text', optional: true },
		],
	},
	finance_facets: {
		read: 'finance.read',
		write: 'finance.write',
		audit: 'party_facet',
		columns: [
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			text('debtor_number', 'debtorNumber'),
			text('creditor_number', 'creditorNumber'),
			text('iban', 'iban'),
			{ column: 'payment_term_days', field: 'paymentTermDays', type: 'integer', nullable: true },
			text('vat_number', 'vatNumber'),
			text('billing_mode', 'billingMode', true),
		],
	},
	referrer_facets: {
		read: 'contacts.read',
		write: 'contacts.write',
		audit: 'party_facet',
		columns: [
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			text('gln_number', 'glnNumber'),
			text('zsr_number', 'zsrNumber'),
			text('specialty', 'specialty'),
			text('institution', 'institution'),
		],
	},
	/** Relationships between parties; a link made for a role follows that role (RLS, streams, write check). */
	party_links: {
		read: 'contacts.read',
		write: 'contacts.write',
		audit: 'party_link',
		columns: [
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			{ column: 'linked_party_id', field: 'linkedPartyId', type: 'uuid', references: 'parties' },
			text('kind', 'kind'),
			text('role', 'role', true),
			text('note', 'note'),
		],
	},
	appointments: {
		read: 'calendar.read',
		write: 'calendar.write',
		audit: 'appointment',
		columns: [
			{ column: 'visit_origin', field: 'visitOrigin', type: 'json', optional: true, nullable: true, serverSet: true },
			{ column: 'reserve_state', field: 'reserveState', type: 'text', nullable: true, optional: true, serverSet: true },
			{ column: 'booking_source', field: 'bookingSource', type: 'text', serverSet: true },
			{
				column: 'booking_type_id',
				field: 'bookingTypeId',
				type: 'uuid',
				nullable: true,
				optional: true,
				serverSet: true,
			},
			{
				column: 'booking_approval_status',
				field: 'bookingApprovalStatus',
				type: 'text',
				nullable: true,
				optional: true,
				serverSet: true,
			},
			text('title', 'title'),
			text('kind', 'kind'),
			text('status', 'status'),
			{ column: 'party_id', field: 'partyId', type: 'uuid', nullable: true, references: 'parties' },
			{ column: 'assignee_id', field: 'assigneeId', type: 'uuid', nullable: true, references: 'users' },
			{ column: 'starts_at', field: 'start', type: 'timestamp' },
			{ column: 'ends_at', field: 'end', type: 'timestamp' },
			text('location', 'location'),
			text('notes', 'notes'),
			{ column: 'series_id', field: 'seriesId', type: 'uuid', nullable: true },
			text('service', 'service', true),
			{
				column: 'preferred_times',
				field: 'preferredTimes',
				type: 'json',
				nullable: true,
				optional: true,
				serverSet: true,
			},
			{ column: 'duration_only', field: 'durationOnly', type: 'boolean', optional: true, serverSet: true },
			{ column: 'arrival_window', field: 'arrivalWindow', type: 'json', nullable: true },
			{ column: 'billed_invoice_id', field: 'billedInvoiceId', type: 'uuid', nullable: true, references: 'invoices' },
			{ column: 'reminded_at', field: 'remindedAt', type: 'timestamp', nullable: true, serverSet: true },
		],
	},
	folders: {
		read: 'documents.read',
		write: 'documents.write',
		audit: null,
		columns: [
			text('name', 'name'),
			{ column: 'parent_id', field: 'parentId', type: 'uuid', nullable: true, references: 'folders' },
		],
	},
	documents: {
		read: 'documents.read',
		write: 'documents.write',
		audit: 'document',
		columns: [
			text('name', 'name'),
			{ column: 'folder_id', field: 'folderId', type: 'uuid', nullable: true, references: 'folders' },
			text('mime_type', 'mimeType'),
			{ column: 'size', field: 'size', type: 'integer' },
			text('data_url', 'dataUrl'),
			{ column: 'targets', field: 'targets', type: 'json' },
			{ column: 'uploaded_by', field: 'uploadedBy', type: 'uuid', references: 'users' },
			{ column: 'locked', field: 'locked', type: 'boolean', serverSet: true },
			// Read by the server from the file (services/document-text.ts), for the full-text search.
			{ column: 'search_text', field: 'searchText', type: 'text', nullable: true, optional: true, serverSet: true },
		],
	},
	invoices: {
		read: 'finance.read',
		write: 'finance.write',
		audit: 'invoice',
		columns: [
			text('number', 'number'),
			text('kind', 'kind'),
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			{ column: 'issue_date', field: 'issueDate', type: 'date' },
			{ column: 'due_date', field: 'dueDate', type: 'date' },
			text('status', 'status'),
			{ column: 'lines', field: 'lines', type: 'json' },
			{ column: 'payments', field: 'payments', type: 'json' },
			{ column: 'reminder_level', field: 'reminderLevel', type: 'integer', serverSet: true },
			{ column: 'reminders', field: 'reminders', type: 'json', serverSet: true },
			text('notes', 'notes'),
			{ column: 'appointment_ids', field: 'appointmentIds', type: 'json' },
			{ column: 'service_from', field: 'serviceFrom', type: 'date', nullable: true },
			{ column: 'service_to', field: 'serviceTo', type: 'date', nullable: true },
			{ column: 'document_id', field: 'documentId', type: 'uuid', nullable: true, serverSet: true },
			{ column: 'pdf_sha256', field: 'pdfSha256', type: 'text', nullable: true, serverSet: true },
			{ column: 'physio_case', field: 'physioCase', type: 'json', nullable: true, optional: true },
		],
	},
	physio_tariff_settings: {
		read: 'finance.read',
		write: 'settings.manage',
		audit: 'tariff_settings',
		columns: [
			{ column: 'canton', field: 'canton', type: 'text', nullable: true },
			text('gln', 'gln'),
			text('zsr', 'zsr'),
			{ column: 'point_values', field: 'pointValues', type: 'json' },
		],
	},
	expenses: {
		read: 'finance.read',
		write: 'finance.write',
		audit: 'expense',
		columns: [
			{ column: 'date', field: 'date', type: 'date' },
			text('description', 'description'),
			text('supplier', 'supplier'),
			text('category', 'category'),
			{ column: 'amount', field: 'amount', type: 'integer' },
			{ column: 'vat_rate', field: 'vatRate', type: 'integer' },
			{ column: 'receipt_id', field: 'receiptId', type: 'uuid', nullable: true, references: 'documents' },
			text('status', 'status'),
		],
	},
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
	/** The workspace's label catalog; groups bound to a role follow that role's read right (RLS and streams). */
	contact_label_groups: {
		read: 'contacts.read',
		write: 'contacts.labels.manage',
		audit: null,
		columns: [
			text('name', 'name'),
			{ column: 'multiple', field: 'multiple', type: 'boolean' },
			text('role', 'role', true),
			{ column: 'position', field: 'position', type: 'integer' },
			{ column: 'archived', field: 'archived', type: 'boolean' },
		],
	},
	contact_labels: {
		read: 'contacts.read',
		write: 'contacts.labels.manage',
		audit: null,
		columns: [
			{ column: 'group_id', field: 'groupId', type: 'uuid', references: 'contact_label_groups' },
			text('name', 'name'),
			text('color', 'color'),
			{ column: 'role', field: 'role', type: 'text', nullable: true, serverSet: true },
			{ column: 'position', field: 'position', type: 'integer' },
			{ column: 'archived', field: 'archived', type: 'boolean' },
		],
	},
	contact_comments: { read: 'contacts.read', write: 'contacts.read', audit: null, columns: commentColumns },
	task_comments: { read: 'planner.read', write: 'planner.read', audit: null, columns: commentColumns },
	invoice_comments: { read: 'finance.read', write: 'finance.read', audit: null, columns: commentColumns },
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
	prescriptions: {
		read: 'physio.read',
		write: 'physio.write',
		audit: 'prescription',
		columns: [
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			text('doctor', 'doctor'),
			text('diagnosis', 'diagnosis'),
			text('tariff', 'tariff'),
			{ column: 'sessions_prescribed', field: 'sessionsPrescribed', type: 'integer' },
			{ column: 'issued_on', field: 'issuedOn', type: 'date' },
			{ column: 'valid_until', field: 'validUntil', type: 'date' },
		],
	},
	physio_notes: { read: 'physio.read', write: 'physio.write', audit: 'note', columns: clinicalNoteColumns },
	spitex_notes: { read: 'spitex.read', write: 'spitex.write', audit: 'note', columns: clinicalNoteColumns },
	time_entries: {
		read: 'spitex.read',
		write: 'spitex.write',
		audit: null,
		columns: [
			{ column: 'user_id', field: 'userId', type: 'uuid', references: 'users' },
			{ column: 'appointment_id', field: 'appointmentId', type: 'uuid', nullable: true, references: 'appointments' },
			{ column: 'date', field: 'date', type: 'date' },
			{ column: 'minutes', field: 'minutes', type: 'integer' },
			text('description', 'description'),
		],
	},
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
	// Spitex services per visit (KLV). Staff record their own visit's services; planners see and correct all.
	care_orders: {
		read: 'spitex.own.read',
		write: 'spitex.write',
		audit: 'care_order',
		columns: [
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			text('doctor', 'doctor'),
			{ column: 'referrer_party_id', field: 'referrerPartyId', type: 'uuid', nullable: true, references: 'parties' },
			text('diagnoses', 'diagnoses'),
			{ column: 'valid_from', field: 'validFrom', type: 'date' },
			{ column: 'valid_until', field: 'validUntil', type: 'date' },
			{ column: 'assessed_on', field: 'assessedOn', type: 'date', nullable: true },
			{ column: 'items', field: 'items', type: 'json' },
		],
	},
	visit_services: {
		read: 'spitex.own.read',
		write: 'spitex.own.read',
		audit: null,
		columns: [
			{ column: 'appointment_id', field: 'appointmentId', type: 'uuid', references: 'appointments' },
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			{ column: 'user_id', field: 'userId', type: 'uuid', references: 'users' },
			text('category', 'category'),
			text('activity', 'activity'),
			{ column: 'minutes', field: 'minutes', type: 'integer' },
			{ column: 'outside_order', field: 'outsideOrder', type: 'boolean' },
		],
	},
	care_months: {
		read: 'spitex.own.read',
		write: 'spitex.release',
		audit: 'care_month',
		columns: [
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			{ column: 'month', field: 'month', type: 'date' },
			text('reason', 'reason'),
			{
				column: 'released_by',
				field: 'releasedBy',
				type: 'uuid',
				nullable: true,
				references: 'users',
				serverSet: true,
			},
			{ column: 'released_at', field: 'releasedAt', type: 'timestamp', nullable: true, serverSet: true },
		],
	},
	care_goals: {
		read: 'spitex.own.read',
		write: 'spitex.write',
		audit: 'care_goal',
		columns: [
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			text('title', 'title'),
			text('measures', 'measures'),
			text('status', 'status'),
			text('note', 'note'),
		],
	},
	medications: {
		read: 'spitex.own.read',
		write: 'spitex.write',
		audit: 'medication',
		columns: [
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			text('name', 'name'),
			text('form', 'form'),
			text('dose_morning', 'doseMorning'),
			text('dose_noon', 'doseNoon'),
			text('dose_evening', 'doseEvening'),
			text('dose_night', 'doseNight'),
			text('as_needed', 'asNeeded'),
			text('handling', 'handling'),
			text('prescribed_by', 'prescribedBy'),
			{ column: 'valid_from', field: 'validFrom', type: 'date' },
			{ column: 'stopped_on', field: 'stoppedOn', type: 'date', nullable: true },
		],
	},
	vital_limits: {
		read: 'spitex.own.read',
		write: 'spitex.write',
		audit: 'vital_limits',
		columns: [
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			{ column: 'limits', field: 'limits', type: 'json' },
		],
	},
	vital_signs: {
		read: 'spitex.own.read',
		write: 'spitex.own.read',
		audit: null,
		columns: [
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			{ column: 'appointment_id', field: 'appointmentId', type: 'uuid', nullable: true, references: 'appointments' },
			{ column: 'measured_at', field: 'measuredAt', type: 'timestamp' },
			{ column: 'measured_by', field: 'measuredBy', type: 'uuid', references: 'users' },
			{ column: 'systolic', field: 'systolic', type: 'integer', nullable: true },
			{ column: 'diastolic', field: 'diastolic', type: 'integer', nullable: true },
			{ column: 'pulse', field: 'pulse', type: 'integer', nullable: true },
			{ column: 'weight_grams', field: 'weightGrams', type: 'integer', nullable: true },
			{ column: 'temperature_tenths', field: 'temperatureTenths', type: 'integer', nullable: true },
			{ column: 'glucose_tenths', field: 'glucoseTenths', type: 'integer', nullable: true },
			{ column: 'spo2', field: 'spo2', type: 'integer', nullable: true },
			text('note', 'note'),
		],
	},
	wounds: {
		read: 'spitex.own.read',
		write: 'spitex.write',
		audit: 'wound',
		columns: [
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			text('location', 'location'),
			text('kind', 'kind'),
			{ column: 'since', field: 'since', type: 'date', nullable: true },
			{ column: 'healed_on', field: 'healedOn', type: 'date', nullable: true },
		],
	},
	wound_entries: {
		read: 'spitex.own.read',
		write: 'spitex.own.read',
		audit: null,
		columns: [
			{ column: 'wound_id', field: 'woundId', type: 'uuid', references: 'wounds' },
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			{ column: 'appointment_id', field: 'appointmentId', type: 'uuid', nullable: true, references: 'appointments' },
			{ column: 'recorded_at', field: 'recordedAt', type: 'timestamp' },
			{ column: 'recorded_by', field: 'recordedBy', type: 'uuid', references: 'users' },
			{ column: 'length_mm', field: 'lengthMm', type: 'integer', nullable: true },
			{ column: 'width_mm', field: 'widthMm', type: 'integer', nullable: true },
			text('condition', 'condition'),
			text('material', 'material'),
			{ column: 'change_every_days', field: 'changeEveryDays', type: 'integer', nullable: true },
			{ column: 'photo_document_id', field: 'photoDocumentId', type: 'uuid', nullable: true, references: 'documents' },
		],
	},
	spitex_visit_needs: {
		read: 'spitex.read',
		write: 'spitex.write',
		audit: 'plan',
		columns: [
			{ column: 'party_id', field: 'partyId', type: 'uuid', references: 'parties' },
			{ column: 'service', field: 'service', type: 'text', optional: true, nullable: true },
			{ column: 'retired', field: 'retired', type: 'boolean', optional: true, serverSet: true },
			text('title', 'title'),
			text('notes', 'notes'),
			{ column: 'starts_on', field: 'startsOn', type: 'date' },
			{ column: 'ends_on', field: 'endsOn', type: 'date' },
			{ column: 'weekdays', field: 'weekdays', type: 'json' },
			{ column: 'interval_days', field: 'intervalDays', type: 'integer', nullable: true },
			{ column: 'interval_weeks', field: 'intervalWeeks', type: 'integer', nullable: true },
			{ column: 'weekly_plan', field: 'weeklyPlan', type: 'json', optional: true, nullable: true, serverSet: true },
			{ column: 'visit_rules', field: 'visitRules', type: 'json', optional: true, nullable: true, serverSet: true },
			text('start_time', 'startTime'),
			{ column: 'duration_minutes', field: 'durationMinutes', type: 'integer' },
			{ column: 'duration_only', field: 'durationOnly', type: 'boolean', optional: true, serverSet: true },
			{ column: 'arrival_window', field: 'arrivalWindow', type: 'json', nullable: true },
		],
	},
	spitex_week_releases: {
		read: 'spitex.own.read',
		write: 'spitex.release',
		audit: 'plan',
		columns: [
			{ column: 'week_start', field: 'weekStart', type: 'date' },
			{ column: 'released_by', field: 'releasedBy', type: 'uuid', references: 'users' },
		],
	},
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

export type SyncedTableName = keyof typeof syncedTables;

export const syncedTableNames = Object.keys(syncedTables) as SyncedTableName[];

/** Columns every synced table has, set by the server. */
export const serverColumns = [
	{ column: 'tenant_id', field: 'tenantId', type: 'uuid' },
	{ column: 'revision', field: 'revision', type: 'integer' },
	{ column: 'created_at', field: 'createdAt', type: 'timestamp' },
	{ column: 'updated_at', field: 'updatedAt', type: 'timestamp' },
] as const satisfies readonly Column[];

/** Columns only the server keeps: they are neither uploaded nor part of the client schema. */
export const serverOnlyColumns: { readonly [table in SyncedTableName]?: readonly string[] } = {
	// Set by triggers from the week's release; sync streams and row-level security read it.
	appointments: ['published', 'booking_meta', 'plan_withdrawn'],
	// Discriminator enforced against `parties.kind` via Composite FK `(tenant_id, party_id, kind)`.
	party_people: ['kind'],
	party_organizations: ['kind'],
	party_links: ['insurer_organization_id'],
};

export function isSyncedTable(name: string): name is SyncedTableName {
	return Object.hasOwn(syncedTables, name);
}

/** Projections used by the directory and activity feed. The upload endpoint only accepts syncedTables. */
export const readOnlyColumns = {
	sync_access: ['tenant_id', 'read_permissions'],
	audit: ['tenant_id', 'actor_id', 'action', 'target', 'created_at'],
	users: ['first_name', 'last_name', 'email', 'avatar_color'],
	memberships: ['tenant_id', 'user_id', 'job_title'],
	/** Minimal client data staff receive for released visits: the `care` and `private` address and phone numbers only. */
	visit_parties: ['tenant_id', 'kind', 'display_name'],
	visit_party_addresses: [
		'tenant_id',
		'party_id',
		'context',
		'street',
		'house_number',
		'zip',
		'city',
		'country',
		'extra',
		'is_primary',
	],
	visit_party_contact_points: ['tenant_id', 'party_id', 'channel', 'context', 'value', 'is_primary'],
	/** Emergency contact and GP links of those clients (`partyCareKinds`), plus their display names and phones. */
	visit_links: ['tenant_id', 'party_id', 'linked_party_id', 'kind'],
	visit_link_parties: ['tenant_id', 'kind', 'display_name'],
	visit_link_contact_points: ['tenant_id', 'party_id', 'channel', 'context', 'value', 'is_primary'],
} as const;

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
export const localRecordTables = { ...syncedTables, ...bookingTables };
export type LocalRecordTableName = keyof typeof localRecordTables;
export type LocalTableName = LocalRecordTableName | keyof typeof readOnlyColumns;
export const localTableNames: LocalTableName[] = [
	...(Object.keys(localRecordTables) as LocalRecordTableName[]),
	'sync_access',
	'audit',
	'users',
	'memberships',
	'visit_parties',
	'visit_party_addresses',
	'visit_party_contact_points',
	'visit_links',
	'visit_link_parties',
	'visit_link_contact_points',
];
