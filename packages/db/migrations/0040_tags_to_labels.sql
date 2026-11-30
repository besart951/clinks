-- Free tags end (`docs/product/kontakt-merkmale.md`, stage 3): every tag a workspace used becomes an option of its
-- group «Etiketten» in the label catalog, and contacts, sign-up forms and campaigns keep option ids instead of text.
-- Then the text columns go. The owner steps outside the forced policies for this transaction only.

ALTER TABLE contacts NO FORCE ROW LEVEL SECURITY;
ALTER TABLE contact_label_groups NO FORCE ROW LEVEL SECURITY;
ALTER TABLE contact_labels NO FORCE ROW LEVEL SECURITY;
ALTER TABLE campaigns NO FORCE ROW LEVEL SECURITY;
ALTER TABLE newsletter_forms NO FORCE ROW LEVEL SECURITY;

-- Every tag in use, per workspace, as it was first written.
CREATE TEMP TABLE used_tags ON COMMIT DROP AS
SELECT DISTINCT ON (tenant_id, lower(trim(tag))) tenant_id, trim(tag) AS name
FROM (
	SELECT c.tenant_id, tag.name AS tag FROM contacts c CROSS JOIN LATERAL jsonb_array_elements_text(c.tags) AS tag(name)
	UNION ALL
	SELECT f.tenant_id, tag.name FROM newsletter_forms f CROSS JOIN LATERAL jsonb_array_elements_text(f.tags) AS tag(name)
	UNION ALL
	SELECT tenant_id, audience_tag FROM campaigns
) AS tags
WHERE length(trim(tag)) BETWEEN 1 AND 60
ORDER BY tenant_id, lower(trim(tag)), name;

-- A workspace with tags and no «Etiketten» group gets one at the end of its catalog.
INSERT INTO contact_label_groups (id, tenant_id, name, multiple, role, position)
SELECT uuidv7(), t.tenant_id, 'Etiketten', true, NULL,
	coalesce((SELECT max(g.position) + 1 FROM contact_label_groups g WHERE g.tenant_id = t.tenant_id), 0)
FROM (SELECT DISTINCT tenant_id FROM used_tags) AS t
WHERE NOT EXISTS (
	SELECT 1 FROM contact_label_groups g WHERE g.tenant_id = t.tenant_id AND g.role IS NULL AND g.name = 'Etiketten'
);

CREATE TEMP TABLE tag_groups ON COMMIT DROP AS
SELECT DISTINCT ON (tenant_id) tenant_id, id AS group_id
FROM contact_label_groups
WHERE role IS NULL AND name = 'Etiketten'
ORDER BY tenant_id, archived, position, id;

-- Each tag becomes an option unless the group has one of that name; colours take turns.
INSERT INTO contact_labels (id, tenant_id, group_id, name, color, position)
SELECT uuidv7(), u.tenant_id, g.group_id, u.name,
	(ARRAY['gray', 'blue', 'green', 'amber', 'violet', 'teal', 'pink', 'red'])[
		1 + (row_number() OVER (PARTITION BY u.tenant_id ORDER BY lower(u.name)) - 1) % 8
	],
	coalesce((SELECT max(l.position) + 1 FROM contact_labels l WHERE l.group_id = g.group_id), 0)
		+ row_number() OVER (PARTITION BY u.tenant_id ORDER BY lower(u.name)) - 1
FROM used_tags u JOIN tag_groups g USING (tenant_id)
WHERE NOT EXISTS (
	SELECT 1 FROM contact_labels l WHERE l.group_id = g.group_id AND lower(l.name) = lower(u.name)
);

-- The option of a tag in a workspace.
CREATE FUNCTION pg_temp.tag_label(tenant uuid, tag text) RETURNS text LANGUAGE sql STABLE AS $$
	SELECT l.id::text FROM contact_labels l JOIN tag_groups g ON g.group_id = l.group_id
	WHERE g.tenant_id = tenant AND l.tenant_id = tenant AND lower(l.name) = lower(trim(tag))
	ORDER BY l.archived, l.position LIMIT 1
$$;

UPDATE contacts c SET labels = (
	SELECT coalesce(jsonb_agg(DISTINCT ids.label), '[]'::jsonb)
	FROM (
		SELECT held.label FROM jsonb_array_elements_text(c.labels) AS held(label)
		UNION
		SELECT pg_temp.tag_label(c.tenant_id, tag.name) FROM jsonb_array_elements_text(c.tags) AS tag(name)
	) AS ids
	WHERE ids.label IS NOT NULL
), revision = revision + 1, updated_at = now()
WHERE c.tags <> '[]'::jsonb;

ALTER TABLE newsletter_forms ADD COLUMN labels jsonb NOT NULL DEFAULT '[]';
UPDATE newsletter_forms f SET labels = (
	SELECT coalesce(jsonb_agg(DISTINCT ids.label), '[]'::jsonb)
	FROM (SELECT pg_temp.tag_label(f.tenant_id, tag.name) AS label FROM jsonb_array_elements_text(f.tags) AS tag(name)) AS ids
	WHERE ids.label IS NOT NULL
)
WHERE f.tags <> '[]'::jsonb;

ALTER TABLE campaigns ADD COLUMN audience_labels jsonb NOT NULL DEFAULT '[]';
UPDATE campaigns SET audience_labels = jsonb_build_array(pg_temp.tag_label(tenant_id, audience_tag))
WHERE pg_temp.tag_label(tenant_id, audience_tag) IS NOT NULL;

-- The language becomes a choice (`contactLanguages`); text that names one is kept, anything else is cleared.
UPDATE contacts SET language = CASE
	WHEN lower(trim(language)) IN ('de', 'de-ch', 'deutsch', 'german', 'allemand') THEN 'de'
	WHEN lower(trim(language)) IN ('fr', 'fr-ch', 'französisch', 'franzoesisch', 'french', 'français') THEN 'fr'
	WHEN lower(trim(language)) IN ('it', 'it-ch', 'italienisch', 'italian', 'italiano') THEN 'it'
	WHEN lower(trim(language)) IN ('en', 'englisch', 'english', 'anglais') THEN 'en'
END, revision = revision + 1, updated_at = now()
WHERE language IS NOT NULL AND language NOT IN ('de', 'fr', 'it', 'en');

ALTER TABLE contacts FORCE ROW LEVEL SECURITY;
ALTER TABLE contact_label_groups FORCE ROW LEVEL SECURITY;
ALTER TABLE contact_labels FORCE ROW LEVEL SECURITY;
ALTER TABLE campaigns FORCE ROW LEVEL SECURITY;
ALTER TABLE newsletter_forms FORCE ROW LEVEL SECURITY;

ALTER TABLE contacts DROP COLUMN tags;
ALTER TABLE newsletter_forms DROP COLUMN tags;
ALTER TABLE campaigns DROP COLUMN audience_tag;
