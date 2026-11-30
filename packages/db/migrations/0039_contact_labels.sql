-- The workspace's catalog of contact labels (`packages/domain/src/contact-labels.ts`): groups such as «Region» with
-- options such as «Biel». Contacts keep the ids of their options in `contacts.labels`; nobody types labels freely.
-- A group bound to a role (e.g. «KLV-Leistungsgruppen» for clients) is seen only by who sees that role.

CREATE TABLE contact_label_groups (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 60),
	multiple boolean NOT NULL DEFAULT false,
	role text CHECK (role IN ('client', 'patient', 'payer', 'referrer', 'supplier')),
	position integer NOT NULL DEFAULT 0,
	archived boolean NOT NULL DEFAULT false,
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE contact_labels (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	group_id uuid NOT NULL REFERENCES contact_label_groups ON DELETE CASCADE,
	name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 60),
	color text NOT NULL DEFAULT 'gray' CHECK (color IN ('gray', 'red', 'amber', 'green', 'teal', 'blue', 'violet', 'pink')),
	-- The group's role, copied by the trigger below, so streams and policies filter options without a join.
	role text,
	position integer NOT NULL DEFAULT 0,
	archived boolean NOT NULL DEFAULT false,
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contact_labels_group ON contact_labels (tenant_id, group_id);

-- A group keeps its role: options and the contacts holding them were chosen for it.
CREATE FUNCTION keep_label_group_role() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF NEW.role IS DISTINCT FROM OLD.role OR NEW.tenant_id <> OLD.tenant_id THEN
		RAISE EXCEPTION 'A label group keeps its role' USING ERRCODE = '23514';
	END IF;
	RETURN NEW;
END $$;
CREATE TRIGGER keep_label_group_role BEFORE UPDATE ON contact_label_groups
	FOR EACH ROW EXECUTE FUNCTION keep_label_group_role();

-- An option takes its group's role and stays in its group.
CREATE FUNCTION copy_label_role() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'UPDATE' AND NEW.group_id <> OLD.group_id THEN
		RAISE EXCEPTION 'An option stays in its group' USING ERRCODE = '23514';
	END IF;
	SELECT g.role INTO NEW.role FROM contact_label_groups g WHERE g.id = NEW.group_id AND g.tenant_id = NEW.tenant_id;
	IF NOT FOUND THEN RAISE EXCEPTION 'Unknown label group' USING ERRCODE = '23503'; END IF;
	RETURN NEW;
END $$;
CREATE TRIGGER copy_label_role BEFORE INSERT OR UPDATE ON contact_labels
	FOR EACH ROW EXECUTE FUNCTION copy_label_role();

ALTER TABLE contact_label_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_label_groups FORCE ROW LEVEL SECURITY;
ALTER TABLE contact_labels ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_labels FORCE ROW LEVEL SECURITY;
-- Groups and options without a role go with the contacts; those with a role with that role's read right.
CREATE POLICY tenant_scope ON contact_label_groups USING (
	tenant_id = current_tenant_id() AND (
		current_user_id() IS NULL OR EXISTS (
			SELECT 1 FROM sync_access s WHERE s.tenant_id = contact_label_groups.tenant_id AND s.user_id = current_user_id()
			AND coalesce(contact_role_permission(contact_label_groups.role), 'contacts.read') = ANY(s.read_permissions)
		)
	)
);
CREATE POLICY tenant_scope ON contact_labels USING (
	tenant_id = current_tenant_id() AND (
		current_user_id() IS NULL OR EXISTS (
			SELECT 1 FROM sync_access s WHERE s.tenant_id = contact_labels.tenant_id AND s.user_id = current_user_id()
			AND coalesce(contact_role_permission(contact_labels.role), 'contacts.read') = ANY(s.read_permissions)
		)
	)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON contact_label_groups TO clinks_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON contact_labels TO clinks_app;
ALTER PUBLICATION powersync ADD TABLE contact_label_groups;
ALTER PUBLICATION powersync ADD TABLE contact_labels;

ALTER TABLE contacts ADD COLUMN labels jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(labels) = 'array');
