ALTER TABLE party_employments
    DROP CONSTRAINT party_employments_tenant_id_person_party_id_fkey,
    DROP CONSTRAINT party_employments_tenant_id_organization_party_id_fkey,
    ADD FOREIGN KEY (tenant_id, person_party_id) REFERENCES party_people (tenant_id, party_id) ON DELETE CASCADE,
    ADD FOREIGN KEY (tenant_id, organization_party_id) REFERENCES party_organizations (tenant_id, party_id) ON DELETE CASCADE;

-- A real FK also covers concurrent changes and removal of the organisation profile.
ALTER TABLE party_links ADD COLUMN insurer_organization_id uuid GENERATED ALWAYS AS
    (CASE WHEN kind = 'insurer' THEN linked_party_id END) STORED,
    ADD FOREIGN KEY (tenant_id, insurer_organization_id)
        REFERENCES party_organizations (tenant_id, party_id) ON DELETE CASCADE;

CREATE FUNCTION demote_employment_primaries() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    -- Move the entries now, before the FK action. Each subsequent row of a multi-row DELETE
    -- sees the new unassigned primary and keeps it. Serialise concurrent deletions for the same party.
    PERFORM id FROM parties WHERE tenant_id = OLD.tenant_id AND id IN (
        SELECT party_id FROM party_contact_points WHERE tenant_id = OLD.tenant_id AND employment_id = OLD.id
        UNION SELECT party_id FROM party_addresses WHERE tenant_id = OLD.tenant_id AND employment_id = OLD.id
    ) ORDER BY id FOR NO KEY UPDATE;
    UPDATE party_contact_points AS p SET employment_id = NULL, revision = revision + 1, updated_at = now(),
        is_primary = p.is_primary AND NOT EXISTS (
            SELECT 1 FROM party_contact_points q WHERE q.tenant_id = p.tenant_id AND q.party_id = p.party_id
            AND q.context = p.context AND q.channel = p.channel AND q.employment_id IS NULL AND q.is_primary)
        WHERE p.tenant_id = OLD.tenant_id AND p.employment_id = OLD.id;
    UPDATE party_addresses AS a SET employment_id = NULL, revision = revision + 1, updated_at = now(),
        is_primary = a.is_primary AND NOT EXISTS (
            SELECT 1 FROM party_addresses b WHERE b.tenant_id = a.tenant_id AND b.party_id = a.party_id
            AND b.context = a.context AND b.employment_id IS NULL AND b.is_primary)
        WHERE a.tenant_id = OLD.tenant_id AND a.employment_id = OLD.id;
    RETURN OLD;
END $$;
CREATE TRIGGER demote_employment_primaries BEFORE DELETE ON party_employments
    FOR EACH ROW EXECUTE FUNCTION demote_employment_primaries();
