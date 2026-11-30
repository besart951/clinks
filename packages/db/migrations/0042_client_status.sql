-- A Spitex client's status (`packages/domain/src/client-status.ts`) becomes a fixed value on the client role instead
-- of a label: the plan depends on it (no new visits while paused or in hospital, ended clients leave the pickers).
-- Options of the suggested group «Klient:innen-Status» move onto the role; the group goes.

ALTER TABLE contact_roles ADD COLUMN status text
	CHECK (status IS NULL OR (role = 'client' AND status IN ('inquiry', 'active', 'paused', 'hospital', 'ended')));

ALTER TABLE contacts NO FORCE ROW LEVEL SECURITY;
ALTER TABLE contact_roles NO FORCE ROW LEVEL SECURITY;
ALTER TABLE contact_label_groups NO FORCE ROW LEVEL SECURITY;
ALTER TABLE contact_labels NO FORCE ROW LEVEL SECURITY;

CREATE TEMP TABLE status_options ON COMMIT DROP AS
SELECT l.id::text AS id, l.tenant_id, CASE lower(trim(l.name))
	WHEN 'anfrage' THEN 'inquiry'
	WHEN 'aktiv' THEN 'active'
	WHEN 'pausiert' THEN 'paused'
	WHEN 'im spital' THEN 'hospital'
	WHEN 'beendet' THEN 'ended'
END AS status
FROM contact_labels l JOIN contact_label_groups g ON g.id = l.group_id
WHERE g.name = 'Klient:innen-Status' AND g.role = 'client';

UPDATE contact_roles r SET status = coalesce((
	SELECT o.status FROM status_options o
	WHERE o.tenant_id = r.tenant_id AND o.status IS NOT NULL
		AND (SELECT c.labels FROM contacts c WHERE c.id = r.contact_id) ? o.id
	LIMIT 1
), 'active'), revision = revision + 1, updated_at = now()
WHERE r.role = 'client';

UPDATE contacts c SET labels = (
	SELECT coalesce(jsonb_agg(held.label), '[]'::jsonb) FROM jsonb_array_elements_text(c.labels) AS held(label)
	WHERE held.label NOT IN (SELECT id FROM status_options)
), revision = revision + 1, updated_at = now()
WHERE EXISTS (SELECT 1 FROM status_options o WHERE c.labels ? o.id);

-- Only groups whose options all became statuses go; a group the workspace extended stays as a label group.
DELETE FROM contact_label_groups g
WHERE g.name = 'Klient:innen-Status' AND g.role = 'client'
	AND NOT EXISTS (SELECT 1 FROM status_options o JOIN contact_labels l ON l.id::text = o.id WHERE l.group_id = g.id AND o.status IS NULL);

ALTER TABLE contacts FORCE ROW LEVEL SECURITY;
ALTER TABLE contact_roles FORCE ROW LEVEL SECURITY;
ALTER TABLE contact_label_groups FORCE ROW LEVEL SECURITY;
ALTER TABLE contact_labels FORCE ROW LEVEL SECURITY;
