ALTER TABLE newsletter_consents ADD COLUMN email text NOT NULL DEFAULT ''
	CHECK (email = lower(trim(email)));
ALTER TABLE parties ADD COLUMN newsletter_email text
	CHECK (newsletter_email IS NULL OR (newsletter_email <> '' AND newsletter_email = lower(trim(newsletter_email))));

-- Historical entries have no address. Use one deterministic primary point from the same tenant;
-- leave the address unknown if none exists. No new consent is recorded by this migration.
CREATE TEMP TABLE newsletter_legacy_email ON COMMIT DROP AS
SELECT DISTINCT ON (tenant_id, party_id) tenant_id, party_id, lower(trim(value)) AS email
FROM party_contact_points
WHERE channel = 'email' AND trim(value) <> ''
ORDER BY tenant_id, party_id, is_primary DESC, created_at, id;

UPDATE newsletter_consents c SET email = e.email FROM newsletter_legacy_email e
WHERE c.tenant_id = e.tenant_id AND c.party_id = e.party_id;
UPDATE parties p SET newsletter_email = e.email FROM newsletter_legacy_email e
WHERE p.tenant_id = e.tenant_id AND p.id = e.party_id AND p.newsletter = 'subscribed';

CREATE INDEX newsletter_consents_by_address ON newsletter_consents (tenant_id, party_id, email, created_at DESC);
