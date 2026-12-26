-- A date anchor for an unassigned duration is not a requested arrival time.
ALTER TABLE appointments ADD COLUMN duration_only boolean NOT NULL DEFAULT false;
ALTER TABLE spitex_visit_needs ADD COLUMN duration_only boolean NOT NULL DEFAULT false;

-- The regular series generator also handles continuations outside the tour editor.
CREATE FUNCTION inherit_visit_duration_mode() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.kind='spitex' AND NEW.series_id IS NOT NULL AND pg_trigger_depth()>1 THEN
  SELECT duration_only, service INTO NEW.duration_only, NEW.service FROM spitex_visit_needs
   WHERE tenant_id=NEW.tenant_id AND id=NEW.series_id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER inherit_visit_duration_mode BEFORE INSERT ON appointments
 FOR EACH ROW EXECUTE FUNCTION inherit_visit_duration_mode();
