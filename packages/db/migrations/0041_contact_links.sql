-- Relationships between contacts (`packages/domain/src/contact-links.ts`): «Ruth Keller is the emergency contact of
-- Fritz Baumann». A link made for a role (e.g. for the Spitex client) is seen only by who sees that role, like the
-- labels; staff get the emergency contact and the GP of the clients they visit through their own streams.
-- The insurer stops being text: each name becomes a link to a company contact.

CREATE TABLE contact_links (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	contact_id uuid NOT NULL REFERENCES contacts ON DELETE CASCADE,
	linked_id uuid NOT NULL REFERENCES contacts ON DELETE CASCADE,
	kind text NOT NULL CHECK (kind IN ('relative', 'emergency', 'gp', 'insurer', 'payer', 'guardian')),
	role text CHECK (role IN ('client', 'patient', 'payer', 'referrer', 'supplier')),
	note text NOT NULL DEFAULT '' CHECK (length(note) <= 200),
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	CHECK (contact_id <> linked_id),
	UNIQUE (contact_id, linked_id, kind)
);
CREATE INDEX contact_links_contact ON contact_links (tenant_id, contact_id);
CREATE INDEX contact_links_linked ON contact_links (tenant_id, linked_id);

-- Both contacts belong to the link's workspace, and a link keeps its ends, kind and role.
CREATE FUNCTION check_contact_link() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'UPDATE' AND (NEW.contact_id <> OLD.contact_id OR NEW.linked_id <> OLD.linked_id
		OR NEW.kind <> OLD.kind OR NEW.role IS DISTINCT FROM OLD.role OR NEW.tenant_id <> OLD.tenant_id) THEN
		RAISE EXCEPTION 'A link keeps its contacts, kind and role' USING ERRCODE = '23514';
	END IF;
	IF (SELECT count(*) FROM contacts c WHERE c.id IN (NEW.contact_id, NEW.linked_id) AND c.tenant_id = NEW.tenant_id) <> 2 THEN
		RAISE EXCEPTION 'Unknown contact' USING ERRCODE = '23503';
	END IF;
	RETURN NEW;
END $$;
CREATE TRIGGER check_contact_link BEFORE INSERT OR UPDATE ON contact_links
	FOR EACH ROW EXECUTE FUNCTION check_contact_link();

ALTER TABLE contact_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_links FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON contact_links USING (
	tenant_id = current_tenant_id() AND (
		current_user_id() IS NULL OR EXISTS (
			SELECT 1 FROM sync_access s WHERE s.tenant_id = contact_links.tenant_id AND s.user_id = current_user_id()
			AND coalesce(contact_role_permission(contact_links.role), 'contacts.read') = ANY(s.read_permissions)
		)
	)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON contact_links TO clinks_app;
ALTER PUBLICATION powersync ADD TABLE contact_links;

-- Insurers: one company contact per name and workspace (an existing company of that name is taken), linked as the
-- insurer. The link goes with the patient or client role where the contact has one.
ALTER TABLE contacts NO FORCE ROW LEVEL SECURITY;
ALTER TABLE contact_links NO FORCE ROW LEVEL SECURITY;
ALTER TABLE contact_roles NO FORCE ROW LEVEL SECURITY;

CREATE TEMP TABLE insurer_names ON COMMIT DROP AS
SELECT DISTINCT ON (tenant_id, lower(trim(insurer))) tenant_id, trim(insurer) AS name
FROM contacts WHERE length(trim(insurer)) > 0
ORDER BY tenant_id, lower(trim(insurer)), trim(insurer);

INSERT INTO contacts (id, tenant_id, kind, company_name)
SELECT uuidv7(), n.tenant_id, 'company', n.name
FROM insurer_names n
WHERE NOT EXISTS (
	SELECT 1 FROM contacts c WHERE c.tenant_id = n.tenant_id AND c.kind = 'company' AND lower(c.company_name) = lower(n.name)
);

INSERT INTO contact_links (id, tenant_id, contact_id, linked_id, kind, role)
SELECT uuidv7(), c.tenant_id, c.id, i.id, 'insurer',
	(SELECT r.role FROM contact_roles r WHERE r.contact_id = c.id AND r.role IN ('patient', 'client') ORDER BY r.role LIMIT 1)
FROM contacts c
CROSS JOIN LATERAL (
	SELECT i.id FROM contacts i
	WHERE i.tenant_id = c.tenant_id AND i.kind = 'company' AND lower(i.company_name) = lower(trim(c.insurer))
	ORDER BY i.archived, i.created_at LIMIT 1
) AS i
WHERE length(trim(c.insurer)) > 0 AND i.id <> c.id;

ALTER TABLE contacts FORCE ROW LEVEL SECURITY;
ALTER TABLE contact_links FORCE ROW LEVEL SECURITY;
ALTER TABLE contact_roles FORCE ROW LEVEL SECURITY;

ALTER TABLE contacts DROP COLUMN insurer;
