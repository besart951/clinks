-- The client cannot change provenance through the sync API.
ALTER TABLE spitex_visit_needs ADD COLUMN service text, ADD COLUMN retired boolean NOT NULL DEFAULT false;
ALTER TABLE appointments ADD COLUMN original_day date, ADD COLUMN generated_revision integer,
 ADD COLUMN plan_withdrawn boolean NOT NULL DEFAULT false;

-- Leave ambiguous legacy appointments protected by their existing revision.
ALTER TABLE appointments NO FORCE ROW LEVEL SECURITY;
ALTER TABLE spitex_visit_needs NO FORCE ROW LEVEL SECURITY;
UPDATE appointments a SET original_day=(a.starts_at AT TIME ZONE t.time_zone)::date,
 generated_revision=1
FROM tenants t, spitex_visit_needs n
WHERE a.tenant_id=t.id AND a.tenant_id=n.tenant_id AND a.series_id=n.id
 AND a.kind='spitex' AND a.party_id=n.party_id AND a.revision=1;
ALTER TABLE appointments FORCE ROW LEVEL SECURITY;
ALTER TABLE spitex_visit_needs FORCE ROW LEVEL SECURITY;
CREATE INDEX tour_occurrences ON appointments(tenant_id,series_id,original_day) WHERE series_id IS NOT NULL;

-- Normal creation and continuation still use the existing generator. A reconciled
-- batch already generates its own delta inside the same transaction.
DROP TRIGGER generate_spitex_visits ON spitex_visit_needs;
CREATE TRIGGER generate_spitex_visits AFTER INSERT OR UPDATE ON spitex_visit_needs
FOR EACH ROW WHEN (current_setting('clinks.tour_edit',true) IS DISTINCT FROM 'on')
EXECUTE FUNCTION generate_spitex_need_visits();

CREATE FUNCTION stamp_tour_occurrence() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.kind='spitex' AND NEW.series_id IS NOT NULL AND NEW.original_day IS NULL AND pg_trigger_depth()>1 THEN
  SELECT (NEW.starts_at AT TIME ZONE t.time_zone)::date,n.service INTO NEW.original_day,NEW.service
   FROM tenants t JOIN spitex_visit_needs n ON n.tenant_id=t.id WHERE t.id=NEW.tenant_id AND n.id=NEW.series_id;
  IF FOUND THEN NEW.generated_revision=NEW.revision; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER stamp_tour_occurrence BEFORE INSERT ON appointments FOR EACH ROW EXECUTE FUNCTION stamp_tour_occurrence();
