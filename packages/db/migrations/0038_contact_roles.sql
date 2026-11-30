-- Fixed roles of a contact (`packages/domain/src/contact-roles.ts`), one row each, instead of free-text tags.
-- A role is seen only with its module booked and its read right: the policy and the sync streams filter rows, so
-- a Physio patient never reaches a Spitex office, and nobody overwrites a role they cannot see.

-- The read right per role. An integration test compares it with `contactRoleAccess`.
CREATE FUNCTION contact_role_permission(role text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
	SELECT CASE role
		WHEN 'client' THEN 'spitex.read'
		WHEN 'patient' THEN 'physio.read'
		WHEN 'payer' THEN 'finance.read'
		WHEN 'referrer' THEN 'contacts.read'
		WHEN 'supplier' THEN 'finance.read'
	END
$$;

CREATE TABLE contact_roles (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	contact_id uuid NOT NULL REFERENCES contacts ON DELETE CASCADE,
	role text NOT NULL CHECK (role IN ('client', 'patient', 'payer', 'referrer', 'supplier')),
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (tenant_id, contact_id, role)
);
CREATE INDEX contact_roles_role ON contact_roles (tenant_id, role);
ALTER TABLE contact_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_roles FORCE ROW LEVEL SECURITY;
-- `sync_access.read_permissions` already leaves out the reads of modules that are not booked.
CREATE POLICY tenant_scope ON contact_roles USING (
	tenant_id = current_tenant_id() AND (
		current_user_id() IS NULL OR EXISTS (
			SELECT 1 FROM sync_access s WHERE s.tenant_id = contact_roles.tenant_id
			AND s.user_id = current_user_id() AND contact_role_permission(contact_roles.role) = ANY(s.read_permissions)
		)
	)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON contact_roles TO clinks_app;
ALTER PUBLICATION powersync ADD TABLE contact_roles;

-- The old role tags become roles and leave the tags. The owner steps outside the forced policies for this
-- transaction only.
ALTER TABLE contacts NO FORCE ROW LEVEL SECURITY;
ALTER TABLE contact_roles NO FORCE ROW LEVEL SECURITY;
CREATE FUNCTION pg_temp.legacy_role(tag text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
	SELECT CASE trim(tag) WHEN 'Klient:in' THEN 'client' WHEN 'Patient:in' THEN 'patient' WHEN 'Kostenträger' THEN 'payer' END
$$;
INSERT INTO contact_roles (id, tenant_id, contact_id, role)
SELECT DISTINCT ON (c.id, pg_temp.legacy_role(tag)) uuidv7(), c.tenant_id, c.id, pg_temp.legacy_role(tag)
FROM contacts c CROSS JOIN LATERAL jsonb_array_elements_text(c.tags) AS tag
WHERE pg_temp.legacy_role(tag) IS NOT NULL;
UPDATE contacts SET tags = (
	SELECT coalesce(jsonb_agg(tag), '[]'::jsonb) FROM jsonb_array_elements_text(tags) AS tag
	WHERE pg_temp.legacy_role(tag) IS NULL
), revision = revision + 1, updated_at = now()
WHERE EXISTS (SELECT 1 FROM jsonb_array_elements_text(tags) AS tag WHERE pg_temp.legacy_role(tag) IS NOT NULL);
ALTER TABLE contacts FORCE ROW LEVEL SECURITY;
ALTER TABLE contact_roles FORCE ROW LEVEL SECURITY;
