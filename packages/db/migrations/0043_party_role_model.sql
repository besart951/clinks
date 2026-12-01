-- Party-Role model with composition over inheritance, typed ContactPoints & Addresses, Employments,
-- dedicated Role Facets (client, patient, employee, finance, referrer), strict per-facet RLS,
-- and tenant-safe Composite (tenant_id, id) foreign keys across all workspace tables.
-- Resets non-production workspace data while preserving auth/accounts, tenants, roles, memberships,
-- billing, mail infrastructure, system_status and audit history.

-- 1. Reset workspace domain data (auth.* users, tenants, roles, memberships & mail infra stay intact).
DELETE FROM auth.document_text_queue;
DELETE FROM auth.appointment_reminders;
DELETE FROM auth.campaign_queue;
DELETE FROM auth.mail_queue;
DELETE FROM auth.one_time_tokens
WHERE invoice_send_id IS NOT NULL
	OR newsletter_request_id IS NOT NULL
	OR document_share_id IS NOT NULL;

ALTER TABLE documents DISABLE TRIGGER keep_locked_document;
ALTER TABLE invoices DISABLE TRIGGER keep_issued_invoice_row;
ALTER TABLE physio_notes DISABLE TRIGGER keep_physio_note;
ALTER TABLE spitex_notes DISABLE TRIGGER keep_spitex_note;

DELETE FROM bank_entries;
DELETE FROM bank_imports;
DELETE FROM invoice_sends;
DELETE FROM document_shares;
DELETE FROM document_versions;
DELETE FROM newsletter_consents;
DELETE FROM newsletter_requests;
DELETE FROM newsletter_forms;
DELETE FROM mail_outbox;
DELETE FROM mails;
DELETE FROM templates;
DELETE FROM campaigns;
DELETE FROM physio_notes;
DELETE FROM spitex_notes;
DELETE FROM prescriptions;
DELETE FROM time_entries;
DELETE FROM spitex_visit_needs;
DELETE FROM spitex_week_releases;
DELETE FROM appointments;
DELETE FROM expenses;
DELETE FROM invoices;
DELETE FROM tasks;
DELETE FROM documents;
DELETE FROM folders;
DELETE FROM notifications;
DELETE FROM contact_comments;
DELETE FROM task_comments;
DELETE FROM invoice_comments;
DELETE FROM contact_links;
DELETE FROM contact_roles;
DELETE FROM contact_labels;
DELETE FROM contact_label_groups;
DELETE FROM contacts;
DELETE FROM planning_rooms;
DELETE FROM invoice_number_counters;
DELETE FROM invoice_number_reservations;

ALTER TABLE documents ENABLE TRIGGER keep_locked_document;
ALTER TABLE invoices ENABLE TRIGGER keep_issued_invoice_row;
ALTER TABLE physio_notes ENABLE TRIGGER keep_physio_note;
ALTER TABLE spitex_notes ENABLE TRIGGER keep_spitex_note;

-- 2. Drop legacy contact tables & replace role permission mapper (now including 'employee').
DROP TRIGGER check_contact_link ON contact_links;
DROP FUNCTION check_contact_link();
DROP TABLE contact_links;
DROP TABLE contact_roles;

CREATE FUNCTION party_role_permission(role text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
	SELECT CASE role
		WHEN 'client' THEN 'spitex.read'
		WHEN 'patient' THEN 'physio.read'
		WHEN 'employee' THEN 'contacts.read'
		WHEN 'payer' THEN 'finance.read'
		WHEN 'referrer' THEN 'contacts.read'
		WHEN 'supplier' THEN 'finance.read'
	END
$$;

DROP POLICY tenant_scope ON contact_label_groups;
DROP POLICY tenant_scope ON contact_labels;
ALTER TABLE contact_label_groups DROP CONSTRAINT contact_label_groups_role_check;
ALTER TABLE contact_label_groups ADD CONSTRAINT contact_label_groups_role_check
	CHECK (role IS NULL OR role IN ('client', 'patient', 'employee', 'payer', 'referrer', 'supplier'));

CREATE POLICY tenant_scope ON contact_label_groups USING (
	tenant_id = current_tenant_id() AND (
		current_user_id() IS NULL OR EXISTS (
			SELECT 1 FROM sync_access s
			WHERE s.tenant_id = contact_label_groups.tenant_id AND s.user_id = current_user_id()
			AND coalesce(party_role_permission(contact_label_groups.role), 'contacts.read') = ANY(s.read_permissions)
		)
	)
) WITH CHECK (tenant_id = current_tenant_id());

CREATE POLICY tenant_scope ON contact_labels USING (
	tenant_id = current_tenant_id() AND (
		current_user_id() IS NULL OR EXISTS (
			SELECT 1 FROM sync_access s
			WHERE s.tenant_id = contact_labels.tenant_id AND s.user_id = current_user_id()
			AND coalesce(party_role_permission(contact_labels.role), 'contacts.read') = ANY(s.read_permissions)
		)
	)
) WITH CHECK (tenant_id = current_tenant_id());

DROP FUNCTION contact_role_permission(text);

-- 3. Add tenant-scoped unique keys (tenant_id, id) on preserved/existing parent tables.
ALTER TABLE roles ADD UNIQUE (tenant_id, id);
ALTER TABLE memberships ADD UNIQUE (tenant_id, id);
ALTER TABLE folders ADD UNIQUE (tenant_id, id);
ALTER TABLE documents ADD UNIQUE (tenant_id, id);
ALTER TABLE invoices ADD UNIQUE (tenant_id, id);
ALTER TABLE appointments ADD UNIQUE (tenant_id, id);
ALTER TABLE campaigns ADD UNIQUE (tenant_id, id);
ALTER TABLE mail_outbox ADD UNIQUE (tenant_id, id);
ALTER TABLE mail_domains ADD UNIQUE (tenant_id, id);
ALTER TABLE mail_senders ADD UNIQUE (tenant_id, id);
ALTER TABLE newsletter_forms ADD UNIQUE (tenant_id, id);
ALTER TABLE bank_imports ADD UNIQUE (tenant_id, id);
ALTER TABLE contact_label_groups ADD UNIQUE (tenant_id, id);

-- 4. Upgrade existing tenant-internal foreign keys to composite (tenant_id, <fk>) constraints.
ALTER TABLE memberships DROP CONSTRAINT memberships_role_id_fkey;
ALTER TABLE memberships ADD CONSTRAINT memberships_role_id_fkey
	FOREIGN KEY (tenant_id, role_id) REFERENCES roles (tenant_id, id);

ALTER TABLE invitations DROP CONSTRAINT invitations_role_id_fkey;
ALTER TABLE invitations ADD CONSTRAINT invitations_role_id_fkey
	FOREIGN KEY (tenant_id, role_id) REFERENCES roles (tenant_id, id);

ALTER TABLE sync_access DROP CONSTRAINT sync_access_id_fkey;
ALTER TABLE sync_access ADD CONSTRAINT sync_access_id_fkey
	FOREIGN KEY (tenant_id, id) REFERENCES memberships (tenant_id, id) ON DELETE CASCADE;

ALTER TABLE folders DROP CONSTRAINT folders_parent_id_fkey;
ALTER TABLE folders ADD CONSTRAINT folders_parent_id_fkey
	FOREIGN KEY (tenant_id, parent_id) REFERENCES folders (tenant_id, id) ON DELETE SET NULL (parent_id);

ALTER TABLE documents DROP CONSTRAINT documents_folder_id_fkey;
ALTER TABLE documents ADD CONSTRAINT documents_folder_id_fkey
	FOREIGN KEY (tenant_id, folder_id) REFERENCES folders (tenant_id, id) ON DELETE SET NULL (folder_id);

ALTER TABLE invoices DROP CONSTRAINT invoices_document_id_fkey;
ALTER TABLE invoices ADD CONSTRAINT invoices_document_id_fkey
	FOREIGN KEY (tenant_id, document_id) REFERENCES documents (tenant_id, id) ON DELETE RESTRICT;

ALTER TABLE expenses DROP CONSTRAINT expenses_receipt_id_fkey;
ALTER TABLE expenses ADD CONSTRAINT expenses_receipt_id_fkey
	FOREIGN KEY (tenant_id, receipt_id) REFERENCES documents (tenant_id, id) ON DELETE SET NULL (receipt_id);

ALTER TABLE physio_notes DROP CONSTRAINT physio_notes_appointment_id_fkey;
ALTER TABLE physio_notes ADD CONSTRAINT physio_notes_appointment_id_fkey
	FOREIGN KEY (tenant_id, appointment_id) REFERENCES appointments (tenant_id, id) ON DELETE SET NULL (appointment_id);

ALTER TABLE spitex_notes DROP CONSTRAINT spitex_notes_appointment_id_fkey;
ALTER TABLE spitex_notes ADD CONSTRAINT spitex_notes_appointment_id_fkey
	FOREIGN KEY (tenant_id, appointment_id) REFERENCES appointments (tenant_id, id) ON DELETE SET NULL (appointment_id);

ALTER TABLE time_entries DROP CONSTRAINT time_entries_appointment_id_fkey;
ALTER TABLE time_entries ADD CONSTRAINT time_entries_appointment_id_fkey
	FOREIGN KEY (tenant_id, appointment_id) REFERENCES appointments (tenant_id, id) ON DELETE SET NULL (appointment_id);

ALTER TABLE invoice_sends DROP CONSTRAINT invoice_sends_invoice_id_fkey;
ALTER TABLE invoice_sends ADD CONSTRAINT invoice_sends_invoice_id_fkey
	FOREIGN KEY (tenant_id, invoice_id) REFERENCES invoices (tenant_id, id) ON DELETE CASCADE;

ALTER TABLE invoice_sends DROP CONSTRAINT invoice_sends_document_id_fkey;
ALTER TABLE invoice_sends ADD CONSTRAINT invoice_sends_document_id_fkey
	FOREIGN KEY (tenant_id, document_id) REFERENCES documents (tenant_id, id);

ALTER TABLE invoice_sends DROP CONSTRAINT invoice_sends_outbox_id_fkey;
ALTER TABLE invoice_sends ADD CONSTRAINT invoice_sends_outbox_id_fkey
	FOREIGN KEY (tenant_id, outbox_id) REFERENCES mail_outbox (tenant_id, id) ON DELETE SET NULL (outbox_id);

ALTER TABLE bank_imports DROP CONSTRAINT bank_imports_document_id_fkey;
ALTER TABLE bank_imports ADD CONSTRAINT bank_imports_document_id_fkey
	FOREIGN KEY (tenant_id, document_id) REFERENCES documents (tenant_id, id);

ALTER TABLE bank_entries DROP CONSTRAINT bank_entries_import_id_fkey;
ALTER TABLE bank_entries ADD CONSTRAINT bank_entries_import_id_fkey
	FOREIGN KEY (tenant_id, import_id) REFERENCES bank_imports (tenant_id, id) ON DELETE CASCADE;

ALTER TABLE bank_entries DROP CONSTRAINT bank_entries_invoice_id_fkey;
ALTER TABLE bank_entries ADD CONSTRAINT bank_entries_invoice_id_fkey
	FOREIGN KEY (tenant_id, invoice_id) REFERENCES invoices (tenant_id, id) ON DELETE SET NULL (invoice_id);

ALTER TABLE mail_outbox DROP CONSTRAINT mail_outbox_campaign_id_fkey;
ALTER TABLE mail_outbox ADD CONSTRAINT mail_outbox_campaign_id_fkey
	FOREIGN KEY (tenant_id, campaign_id) REFERENCES campaigns (tenant_id, id) ON DELETE SET NULL (campaign_id);

ALTER TABLE mail_outbox DROP CONSTRAINT mail_outbox_sender_id_fkey;
ALTER TABLE mail_outbox ADD CONSTRAINT mail_outbox_sender_id_fkey
	FOREIGN KEY (tenant_id, sender_id) REFERENCES mail_senders (tenant_id, id) ON DELETE SET NULL (sender_id);

ALTER TABLE mail_senders DROP CONSTRAINT mail_senders_domain_id_fkey;
ALTER TABLE mail_senders ADD CONSTRAINT mail_senders_domain_id_fkey
	FOREIGN KEY (tenant_id, domain_id) REFERENCES mail_domains (tenant_id, id) ON DELETE CASCADE;

ALTER TABLE newsletter_requests DROP CONSTRAINT newsletter_requests_form_id_fkey;
ALTER TABLE newsletter_requests ADD CONSTRAINT newsletter_requests_form_id_fkey
	FOREIGN KEY (tenant_id, form_id) REFERENCES newsletter_forms (tenant_id, id) ON DELETE CASCADE;

ALTER TABLE newsletter_consents DROP CONSTRAINT newsletter_consents_campaign_id_fkey;
ALTER TABLE newsletter_consents ADD CONSTRAINT newsletter_consents_campaign_id_fkey
	FOREIGN KEY (tenant_id, campaign_id) REFERENCES campaigns (tenant_id, id) ON DELETE SET NULL (campaign_id);

ALTER TABLE document_shares DROP CONSTRAINT document_shares_document_id_fkey;
ALTER TABLE document_shares ADD CONSTRAINT document_shares_document_id_fkey
	FOREIGN KEY (tenant_id, document_id) REFERENCES documents (tenant_id, id) ON DELETE CASCADE;

ALTER TABLE contact_labels DROP CONSTRAINT contact_labels_group_id_fkey;
ALTER TABLE contact_labels ADD CONSTRAINT contact_labels_group_id_fkey
	FOREIGN KEY (tenant_id, group_id) REFERENCES contact_label_groups (tenant_id, id) ON DELETE CASCADE;

ALTER TABLE auth.mail_queue DROP CONSTRAINT mail_queue_outbox_id_fkey;
ALTER TABLE auth.mail_queue ADD CONSTRAINT mail_queue_outbox_id_fkey
	FOREIGN KEY (tenant_id, outbox_id) REFERENCES mail_outbox (tenant_id, id) ON DELETE CASCADE;

ALTER TABLE auth.mail_domain_keys DROP CONSTRAINT mail_domain_keys_domain_id_fkey;
ALTER TABLE auth.mail_domain_keys ADD CONSTRAINT mail_domain_keys_domain_id_fkey
	FOREIGN KEY (tenant_id, domain_id) REFERENCES mail_domains (tenant_id, id) ON DELETE CASCADE;

ALTER TABLE auth.campaign_queue DROP CONSTRAINT campaign_queue_campaign_id_fkey;
ALTER TABLE auth.campaign_queue ADD CONSTRAINT campaign_queue_campaign_id_fkey
	FOREIGN KEY (tenant_id, campaign_id) REFERENCES campaigns (tenant_id, id) ON DELETE CASCADE;

ALTER TABLE auth.appointment_reminders DROP CONSTRAINT appointment_reminders_appointment_id_fkey;
ALTER TABLE auth.appointment_reminders ADD CONSTRAINT appointment_reminders_appointment_id_fkey
	FOREIGN KEY (tenant_id, appointment_id) REFERENCES appointments (tenant_id, id) ON DELETE CASCADE;

ALTER TABLE auth.document_text_queue DROP CONSTRAINT document_text_queue_document_id_fkey;
ALTER TABLE auth.document_text_queue ADD CONSTRAINT document_text_queue_document_id_fkey
	FOREIGN KEY (tenant_id, document_id) REFERENCES documents (tenant_id, id) ON DELETE CASCADE;

-- 5. Create core Party-Role tables (parties, identities, employments, contact points, addresses, roles, facets, links).
CREATE TABLE parties (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	kind text NOT NULL CHECK (kind IN ('person', 'organization')),
	display_name text NOT NULL DEFAULT '',
	language text CHECK (language IS NULL OR language IN ('de', 'fr', 'it', 'en')),
	notes text NOT NULL DEFAULT '',
	labels jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(labels) = 'array'),
	newsletter text NOT NULL DEFAULT 'none' CHECK (newsletter IN ('none', 'pending', 'subscribed', 'unsubscribed')),
	newsletter_consent_at timestamptz,
	reminders boolean NOT NULL DEFAULT true,
	archived boolean NOT NULL DEFAULT false,
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (tenant_id, id),
	UNIQUE (tenant_id, id, kind)
);
CREATE INDEX parties_tenant_name ON parties (tenant_id, display_name);

CREATE TABLE party_people (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	party_id uuid NOT NULL CHECK (party_id = id),
	kind text NOT NULL DEFAULT 'person' CHECK (kind = 'person'),
	first_name text NOT NULL DEFAULT '',
	last_name text NOT NULL DEFAULT '',
	salutation text NOT NULL DEFAULT '',
	title text NOT NULL DEFAULT '',
	birthday date,
	gender text NOT NULL DEFAULT '',
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (tenant_id, party_id),
	FOREIGN KEY (tenant_id, party_id, kind) REFERENCES parties (tenant_id, id, kind) ON DELETE CASCADE
);

CREATE TABLE party_organizations (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	party_id uuid NOT NULL CHECK (party_id = id),
	kind text NOT NULL DEFAULT 'organization' CHECK (kind = 'organization'),
	name text NOT NULL DEFAULT '',
	legal_form text NOT NULL DEFAULT '',
	uid_number text NOT NULL DEFAULT '',
	vat_number text NOT NULL DEFAULT '',
	industry text NOT NULL DEFAULT '',
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (tenant_id, party_id),
	FOREIGN KEY (tenant_id, party_id, kind) REFERENCES parties (tenant_id, id, kind) ON DELETE CASCADE
);

CREATE TABLE party_employments (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	person_party_id uuid NOT NULL,
	organization_party_id uuid NOT NULL,
	role_title text NOT NULL DEFAULT '',
	department text NOT NULL DEFAULT '',
	start_date date,
	end_date date,
	is_primary boolean NOT NULL DEFAULT false,
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	CHECK (person_party_id <> organization_party_id),
	CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date),
	UNIQUE (tenant_id, id),
	FOREIGN KEY (tenant_id, person_party_id) REFERENCES parties (tenant_id, id) ON DELETE CASCADE,
	FOREIGN KEY (tenant_id, organization_party_id) REFERENCES parties (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX party_employments_person ON party_employments (tenant_id, person_party_id);
CREATE INDEX party_employments_org ON party_employments (tenant_id, organization_party_id);
CREATE UNIQUE INDEX party_employments_one_primary ON party_employments (tenant_id, person_party_id) WHERE is_primary;

CREATE TABLE party_contact_points (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	party_id uuid NOT NULL,
	channel text NOT NULL CHECK (channel IN ('email', 'phone', 'mobile', 'fax', 'website')),
	context text NOT NULL CHECK (context IN ('private', 'business', 'emergency', 'billing', 'care')),
	employment_id uuid,
	value text NOT NULL DEFAULT '',
	label text NOT NULL DEFAULT '',
	is_primary boolean NOT NULL DEFAULT false,
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	FOREIGN KEY (tenant_id, party_id) REFERENCES parties (tenant_id, id) ON DELETE CASCADE,
	FOREIGN KEY (tenant_id, employment_id) REFERENCES party_employments (tenant_id, id) ON DELETE SET NULL (employment_id)
);
CREATE INDEX party_contact_points_party ON party_contact_points (tenant_id, party_id, channel);
CREATE INDEX party_contact_points_email_lookup ON party_contact_points (tenant_id, lower(value)) WHERE channel = 'email';
CREATE UNIQUE INDEX party_contact_points_one_primary ON party_contact_points (
	tenant_id, party_id, channel, context, coalesce(employment_id, '00000000-0000-0000-0000-000000000000'::uuid)
) WHERE is_primary;

CREATE TABLE party_addresses (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	party_id uuid NOT NULL,
	context text NOT NULL CHECK (context IN ('private', 'business', 'billing', 'care', 'mailing')),
	employment_id uuid,
	street text NOT NULL DEFAULT '',
	house_number text NOT NULL DEFAULT '',
	zip text NOT NULL DEFAULT '',
	city text NOT NULL DEFAULT '',
	country text NOT NULL DEFAULT 'CH',
	extra text NOT NULL DEFAULT '',
	is_primary boolean NOT NULL DEFAULT false,
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	FOREIGN KEY (tenant_id, party_id) REFERENCES parties (tenant_id, id) ON DELETE CASCADE,
	FOREIGN KEY (tenant_id, employment_id) REFERENCES party_employments (tenant_id, id) ON DELETE SET NULL (employment_id)
);
CREATE INDEX party_addresses_party ON party_addresses (tenant_id, party_id);
CREATE UNIQUE INDEX party_addresses_one_primary ON party_addresses (
	tenant_id, party_id, context, coalesce(employment_id, '00000000-0000-0000-0000-000000000000'::uuid)
) WHERE is_primary;

CREATE TABLE party_roles (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	party_id uuid NOT NULL,
	role text NOT NULL CHECK (role IN ('client', 'patient', 'employee', 'payer', 'referrer', 'supplier')),
	status text CHECK (status IS NULL OR (role = 'client' AND status IN ('inquiry', 'active', 'paused', 'hospital', 'ended'))),
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (tenant_id, party_id, role),
	FOREIGN KEY (tenant_id, party_id) REFERENCES parties (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX party_roles_role ON party_roles (tenant_id, role);

CREATE TABLE client_facets (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	party_id uuid NOT NULL,
	status text NOT NULL DEFAULT 'active' CHECK (status IN ('inquiry', 'active', 'paused', 'hospital', 'ended')),
	ahv_number text NOT NULL DEFAULT '',
	insurance_number text NOT NULL DEFAULT '',
	billing_mode text CHECK (billing_mode IS NULL OR billing_mode IN ('tiers_garant', 'tiers_payant')),
	care_level text NOT NULL DEFAULT '',
	klv_note text NOT NULL DEFAULT '',
	region text NOT NULL DEFAULT '',
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (tenant_id, party_id),
	FOREIGN KEY (tenant_id, party_id) REFERENCES parties (tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE patient_facets (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	party_id uuid NOT NULL,
	ahv_number text NOT NULL DEFAULT '',
	insurance_number text NOT NULL DEFAULT '',
	billing_mode text CHECK (billing_mode IS NULL OR billing_mode IN ('tiers_garant', 'tiers_payant')),
	referral_note text NOT NULL DEFAULT '',
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (tenant_id, party_id),
	FOREIGN KEY (tenant_id, party_id) REFERENCES parties (tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE employee_facets (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	party_id uuid NOT NULL,
	user_id uuid REFERENCES users ON DELETE SET NULL,
	employee_number text NOT NULL DEFAULT '',
	job_title text NOT NULL DEFAULT '',
	department text NOT NULL DEFAULT '',
	weekly_target_minutes integer CHECK (weekly_target_minutes IS NULL OR weekly_target_minutes >= 0),
	active boolean NOT NULL DEFAULT true,
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (tenant_id, party_id),
	FOREIGN KEY (tenant_id, party_id) REFERENCES parties (tenant_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX employee_facets_user ON employee_facets (tenant_id, user_id) WHERE user_id IS NOT NULL;

CREATE TABLE finance_facets (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	party_id uuid NOT NULL,
	debtor_number text NOT NULL DEFAULT '',
	creditor_number text NOT NULL DEFAULT '',
	iban text NOT NULL DEFAULT '',
	payment_term_days integer CHECK (payment_term_days IS NULL OR payment_term_days >= 0),
	vat_number text NOT NULL DEFAULT '',
	billing_mode text CHECK (billing_mode IS NULL OR billing_mode IN ('tiers_garant', 'tiers_payant')),
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (tenant_id, party_id),
	FOREIGN KEY (tenant_id, party_id) REFERENCES parties (tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE referrer_facets (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	party_id uuid NOT NULL,
	gln_number text NOT NULL DEFAULT '',
	zsr_number text NOT NULL DEFAULT '',
	specialty text NOT NULL DEFAULT '',
	institution text NOT NULL DEFAULT '',
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (tenant_id, party_id),
	FOREIGN KEY (tenant_id, party_id) REFERENCES parties (tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE party_links (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	party_id uuid NOT NULL,
	linked_party_id uuid NOT NULL,
	kind text NOT NULL CHECK (kind IN ('relative', 'emergency', 'gp', 'insurer', 'payer', 'guardian')),
	role text CHECK (role IS NULL OR role IN ('client', 'patient', 'employee', 'payer', 'referrer', 'supplier')),
	note text NOT NULL DEFAULT '' CHECK (length(note) <= 200),
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	CHECK (party_id <> linked_party_id),
	FOREIGN KEY (tenant_id, party_id) REFERENCES parties (tenant_id, id) ON DELETE CASCADE,
	FOREIGN KEY (tenant_id, linked_party_id) REFERENCES parties (tenant_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX party_links_unique ON party_links (tenant_id, party_id, linked_party_id, kind, coalesce(role, ''));
CREATE INDEX party_links_party ON party_links (tenant_id, party_id);
CREATE INDEX party_links_linked ON party_links (tenant_id, linked_party_id);

CREATE FUNCTION check_party_link() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'UPDATE' AND (NEW.party_id <> OLD.party_id OR NEW.linked_party_id <> OLD.linked_party_id
		OR NEW.kind <> OLD.kind OR NEW.role IS DISTINCT FROM OLD.role OR NEW.tenant_id <> OLD.tenant_id) THEN
		RAISE EXCEPTION 'A link keeps its parties, kind and role' USING ERRCODE = '23514';
	END IF;
	RETURN NEW;
END $$;
CREATE TRIGGER check_party_link BEFORE UPDATE ON party_links
	FOR EACH ROW EXECUTE FUNCTION check_party_link();

-- 6. Enable strict per-table / per-facet RLS, permissions and PowerSync replication.
-- Who a party is and how to reach it is tenant data like the other modules' tables: the API reads a name and an
-- address for an invoice, a reminder or a filed mail also for people who do not manage contacts, and checks the
-- right of each request itself. Devices get these rows only through the sync streams (`contacts.read`).
DO $$
DECLARE
	name text;
BEGIN
	FOREACH name IN ARRAY ARRAY[
		'parties', 'party_people', 'party_organizations', 'party_employments',
		'party_contact_points', 'party_addresses'
	] LOOP
		EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', name);
		EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', name);
		EXECUTE format(
			'CREATE POLICY tenant_scope ON %I USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id())',
			name
		);
		EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO clinks_app', name);
	END LOOP;
	-- What a role adds to a party follows the role: per user, like the facets of the modules below.
	FOREACH name IN ARRAY ARRAY['employee_facets', 'referrer_facets'] LOOP
		EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', name);
		EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', name);
		EXECUTE format(
			'CREATE POLICY tenant_scope ON %I USING (tenant_id = current_tenant_id() AND (current_user_id() IS NULL OR EXISTS (SELECT 1 FROM sync_access s WHERE s.tenant_id = %I.tenant_id AND s.user_id = current_user_id() AND ''contacts.read'' = ANY(s.read_permissions)))) WITH CHECK (tenant_id = current_tenant_id())',
			name, name
		);
		EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO clinks_app', name);
	END LOOP;
END $$;

ALTER TABLE client_facets ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_facets FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON client_facets USING (
	tenant_id = current_tenant_id() AND (
		current_user_id() IS NULL OR EXISTS (
			SELECT 1 FROM sync_access s
			WHERE s.tenant_id = client_facets.tenant_id AND s.user_id = current_user_id()
			AND 'spitex.read' = ANY(s.read_permissions)
		)
	)
) WITH CHECK (tenant_id = current_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON client_facets TO clinks_app;

ALTER TABLE patient_facets ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_facets FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON patient_facets USING (
	tenant_id = current_tenant_id() AND (
		current_user_id() IS NULL OR EXISTS (
			SELECT 1 FROM sync_access s
			WHERE s.tenant_id = patient_facets.tenant_id AND s.user_id = current_user_id()
			AND 'physio.read' = ANY(s.read_permissions)
		)
	)
) WITH CHECK (tenant_id = current_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON patient_facets TO clinks_app;

ALTER TABLE finance_facets ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_facets FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON finance_facets USING (
	tenant_id = current_tenant_id() AND (
		current_user_id() IS NULL OR EXISTS (
			SELECT 1 FROM sync_access s
			WHERE s.tenant_id = finance_facets.tenant_id AND s.user_id = current_user_id()
			AND 'finance.read' = ANY(s.read_permissions)
		)
	)
) WITH CHECK (tenant_id = current_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON finance_facets TO clinks_app;

ALTER TABLE party_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE party_roles FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON party_roles USING (
	tenant_id = current_tenant_id() AND (
		current_user_id() IS NULL OR EXISTS (
			SELECT 1 FROM sync_access s
			WHERE s.tenant_id = party_roles.tenant_id AND s.user_id = current_user_id()
			AND party_role_permission(party_roles.role) = ANY(s.read_permissions)
		)
	)
) WITH CHECK (tenant_id = current_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON party_roles TO clinks_app;

ALTER TABLE party_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE party_links FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON party_links USING (
	tenant_id = current_tenant_id() AND (
		current_user_id() IS NULL OR EXISTS (
			SELECT 1 FROM sync_access s
			WHERE s.tenant_id = party_links.tenant_id AND s.user_id = current_user_id()
			AND coalesce(party_role_permission(party_links.role), 'contacts.read') = ANY(s.read_permissions)
		)
	)
) WITH CHECK (tenant_id = current_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON party_links TO clinks_app;

ALTER PUBLICATION powersync ADD TABLE
	parties, party_people, party_organizations, party_employments,
	party_contact_points, party_addresses, party_roles,
	client_facets, patient_facets, employee_facets, finance_facets, referrer_facets,
	party_links;

DO $$
BEGIN
	IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'clinks_sync') THEN
		GRANT SELECT ON
			parties, party_people, party_organizations, party_employments,
			party_contact_points, party_addresses, party_roles,
			client_facets, patient_facets, employee_facets, finance_facets, referrer_facets,
			party_links
		TO clinks_sync;
	END IF;
END $$;

-- 7. Rename contact_id -> party_id across referencing tables and point Composite FKs to parties, then drop contacts.
ALTER TABLE appointments DROP CONSTRAINT appointments_contact_id_fkey;
ALTER TABLE appointments RENAME COLUMN contact_id TO party_id;
ALTER TABLE appointments ADD CONSTRAINT appointments_party_id_fkey
	FOREIGN KEY (tenant_id, party_id) REFERENCES parties (tenant_id, id) ON DELETE SET NULL (party_id);

ALTER TABLE invoices DROP CONSTRAINT invoices_contact_id_fkey;
ALTER TABLE invoices RENAME COLUMN contact_id TO party_id;
ALTER TABLE invoices ADD CONSTRAINT invoices_party_id_fkey
	FOREIGN KEY (tenant_id, party_id) REFERENCES parties (tenant_id, id) ON DELETE RESTRICT;

ALTER TABLE tasks DROP CONSTRAINT tasks_contact_id_fkey;
ALTER TABLE tasks RENAME COLUMN contact_id TO party_id;
ALTER TABLE tasks ADD CONSTRAINT tasks_party_id_fkey
	FOREIGN KEY (tenant_id, party_id) REFERENCES parties (tenant_id, id) ON DELETE SET NULL (party_id);

ALTER TABLE mails DROP CONSTRAINT mails_contact_id_fkey;
ALTER TABLE mails RENAME COLUMN contact_id TO party_id;
ALTER TABLE mails ADD CONSTRAINT mails_party_id_fkey
	FOREIGN KEY (tenant_id, party_id) REFERENCES parties (tenant_id, id) ON DELETE SET NULL (party_id);

ALTER TABLE mail_outbox DROP CONSTRAINT mail_outbox_contact_id_fkey;
ALTER TABLE mail_outbox RENAME COLUMN contact_id TO party_id;
ALTER TABLE mail_outbox ADD CONSTRAINT mail_outbox_party_id_fkey
	FOREIGN KEY (tenant_id, party_id) REFERENCES parties (tenant_id, id) ON DELETE SET NULL (party_id);

ALTER TABLE prescriptions DROP CONSTRAINT prescriptions_contact_id_fkey;
ALTER TABLE prescriptions RENAME COLUMN contact_id TO party_id;
ALTER TABLE prescriptions ADD CONSTRAINT prescriptions_party_id_fkey
	FOREIGN KEY (tenant_id, party_id) REFERENCES parties (tenant_id, id) ON DELETE RESTRICT;

ALTER TABLE physio_notes DROP CONSTRAINT physio_notes_contact_id_fkey;
ALTER TABLE physio_notes RENAME COLUMN contact_id TO party_id;
ALTER TABLE physio_notes ADD CONSTRAINT physio_notes_party_id_fkey
	FOREIGN KEY (tenant_id, party_id) REFERENCES parties (tenant_id, id) ON DELETE RESTRICT;

ALTER TABLE spitex_notes DROP CONSTRAINT spitex_notes_contact_id_fkey;
ALTER TABLE spitex_notes RENAME COLUMN contact_id TO party_id;
ALTER TABLE spitex_notes ADD CONSTRAINT spitex_notes_party_id_fkey
	FOREIGN KEY (tenant_id, party_id) REFERENCES parties (tenant_id, id) ON DELETE RESTRICT;

ALTER TABLE spitex_visit_needs DROP CONSTRAINT spitex_visit_needs_contact_id_fkey;
ALTER TABLE spitex_visit_needs RENAME COLUMN contact_id TO party_id;
ALTER TABLE spitex_visit_needs ADD CONSTRAINT spitex_visit_needs_party_id_fkey
	FOREIGN KEY (tenant_id, party_id) REFERENCES parties (tenant_id, id) ON DELETE RESTRICT;
DROP INDEX spitex_visit_needs_client;
CREATE INDEX spitex_visit_needs_client ON spitex_visit_needs (tenant_id, party_id);

ALTER TABLE newsletter_consents DROP CONSTRAINT newsletter_consents_contact_id_fkey;
ALTER TABLE newsletter_consents RENAME COLUMN contact_id TO party_id;
ALTER TABLE newsletter_consents ADD CONSTRAINT newsletter_consents_party_id_fkey
	FOREIGN KEY (tenant_id, party_id) REFERENCES parties (tenant_id, id) ON DELETE CASCADE;
DROP INDEX newsletter_consents_contact;
CREATE INDEX newsletter_consents_party ON newsletter_consents (tenant_id, party_id, created_at);

ALTER TABLE contact_comments DROP CONSTRAINT contact_comments_target_check;
ALTER TABLE contact_comments ADD CONSTRAINT contact_comments_target_check CHECK (target->>'kind' = 'party');

DROP TABLE contacts;

-- Update keep_issued_invoice, keep_clinical_note and generate_spitex_need_visits triggers for party_id and merges.
CREATE OR REPLACE FUNCTION keep_issued_invoice() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF OLD.status <> 'draft' AND (
		NEW.kind IS DISTINCT FROM OLD.kind
		OR (NEW.party_id IS DISTINCT FROM OLD.party_id AND current_setting('clinks.merging_party', true) IS DISTINCT FROM 'on')
		OR NEW.issue_date IS DISTINCT FROM OLD.issue_date OR NEW.due_date IS DISTINCT FROM OLD.due_date
		OR NEW.lines IS DISTINCT FROM OLD.lines OR NEW.notes IS DISTINCT FROM OLD.notes
		OR NEW.service_from IS DISTINCT FROM OLD.service_from OR NEW.service_to IS DISTINCT FROM OLD.service_to
		OR NEW.appointment_ids IS DISTINCT FROM OLD.appointment_ids OR NEW.status = 'draft'
	) THEN
		RAISE EXCEPTION 'issued invoices cannot be changed' USING ERRCODE = '23514';
	END IF;
	IF OLD.document_id IS NOT NULL AND (NEW.document_id IS DISTINCT FROM OLD.document_id
		OR NEW.pdf_sha256 IS DISTINCT FROM OLD.pdf_sha256) THEN
		RAISE EXCEPTION 'the archived invoice file cannot be replaced' USING ERRCODE = '23514';
	END IF;
	RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION keep_clinical_note() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'UPDATE' AND current_setting('clinks.merging_party', true) = 'on'
		AND NEW.id = OLD.id AND NEW.tenant_id = OLD.tenant_id AND NEW.kind = OLD.kind
		AND NEW.appointment_id IS NOT DISTINCT FROM OLD.appointment_id
		AND NEW.date = OLD.date AND NEW.author_id = OLD.author_id
		AND NEW.subjective = OLD.subjective AND NEW.objective = OLD.objective
		AND NEW.assessment = OLD.assessment AND NEW.plan = OLD.plan THEN
		RETURN NEW;
	END IF;
	RAISE EXCEPTION 'clinical notes are append-only' USING ERRCODE = '23514';
END $$;

CREATE OR REPLACE FUNCTION generate_spitex_need_visits() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	zone text;
BEGIN
	IF TG_OP = 'UPDATE' THEN
		IF current_setting('clinks.merging_party', true) = 'on'
			AND (to_jsonb(NEW) - ARRAY['party_id', 'revision', 'updated_at'])
				= (to_jsonb(OLD) - ARRAY['party_id', 'revision', 'updated_at']) THEN
			RETURN NEW;
		END IF;
		IF NEW.party_id <> OLD.party_id OR NEW.tenant_id <> OLD.tenant_id THEN
			RAISE EXCEPTION 'A need belongs to one client' USING ERRCODE = '23514';
		END IF;
		IF (to_jsonb(NEW) - ARRAY['revision', 'updated_at']) = (to_jsonb(OLD) - ARRAY['revision', 'updated_at']) THEN
			RETURN NEW;
		END IF;
		IF NEW.starts_on <= OLD.ends_on THEN
			RAISE EXCEPTION 'Planning periods overlap' USING ERRCODE = '23514';
		END IF;
	END IF;
	IF current_setting('clinks.import_visit_snapshot', true) = 'on' THEN
		RETURN NEW;
	END IF;
	SELECT time_zone INTO STRICT zone FROM tenants WHERE id = NEW.tenant_id;
	INSERT INTO appointments (id, tenant_id, party_id, series_id, title, notes, kind, status, starts_at, ends_at, arrival_window)
	SELECT uuidv7(), NEW.tenant_id, NEW.party_id, NEW.id, NEW.title, NEW.notes, 'spitex', 'planned',
		slot, slot + make_interval(mins => NEW.duration_minutes), NEW.arrival_window
	FROM generate_series(0, NEW.ends_on - NEW.starts_on) AS offsets(n)
	CROSS JOIN LATERAL (SELECT ((NEW.starts_on + n) + NEW.start_time::time) AT TIME ZONE zone AS slot) AS times
	WHERE NEW.weekdays @> to_jsonb(extract(isodow FROM NEW.starts_on + n)::int);
	IF NOT FOUND THEN
		RAISE EXCEPTION 'No matching planning day' USING ERRCODE = '23514';
	END IF;
	RETURN NEW;
END $$;

-- 8. Bootstrap preserved active workspace members into employee parties + employee_facets.
ALTER TABLE parties NO FORCE ROW LEVEL SECURITY;
ALTER TABLE party_people NO FORCE ROW LEVEL SECURITY;
ALTER TABLE party_contact_points NO FORCE ROW LEVEL SECURITY;
ALTER TABLE party_roles NO FORCE ROW LEVEL SECURITY;
ALTER TABLE employee_facets NO FORCE ROW LEVEL SECURITY;

CREATE TEMP TABLE bootstrapped_employees ON COMMIT DROP AS
SELECT
	m.tenant_id,
	m.user_id,
	coalesce(m.job_title, '') AS job_title,
	coalesce(u.first_name, '') AS first_name,
	coalesce(u.last_name, '') AS last_name,
	coalesce(u.email, '') AS email,
	uuidv7() AS party_id
FROM memberships m
JOIN users u ON u.id = m.user_id
WHERE m.status = 'active' AND m.platform_access = false;

INSERT INTO parties (id, tenant_id, kind, display_name)
SELECT
	party_id,
	tenant_id,
	'person',
	coalesce(nullif(trim(first_name || ' ' || last_name), ''), email)
FROM bootstrapped_employees;

INSERT INTO party_people (id, tenant_id, party_id, kind, first_name, last_name)
SELECT party_id, tenant_id, party_id, 'person', first_name, last_name
FROM bootstrapped_employees;

INSERT INTO party_contact_points (id, tenant_id, party_id, channel, context, value, is_primary)
SELECT uuidv7(), tenant_id, party_id, 'email', 'business', lower(trim(email)), true
FROM bootstrapped_employees
WHERE length(trim(email)) > 0;

INSERT INTO party_roles (id, tenant_id, party_id, role)
SELECT uuidv7(), tenant_id, party_id, 'employee'
FROM bootstrapped_employees;

INSERT INTO employee_facets (id, tenant_id, party_id, user_id, job_title, active)
SELECT uuidv7(), tenant_id, party_id, user_id, job_title, true
FROM bootstrapped_employees;

ALTER TABLE parties FORCE ROW LEVEL SECURITY;
ALTER TABLE party_people FORCE ROW LEVEL SECURITY;
ALTER TABLE party_contact_points FORCE ROW LEVEL SECURITY;
ALTER TABLE party_roles FORCE ROW LEVEL SECURITY;
ALTER TABLE employee_facets FORCE ROW LEVEL SECURITY;
