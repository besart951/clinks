-- Rule revisions never generate a second copy of an existing period.
ALTER TABLE spitex_visit_needs ADD COLUMN visit_rules jsonb;
ALTER TABLE appointments ADD COLUMN visit_origin jsonb;

DROP TRIGGER generate_spitex_visits ON spitex_visit_needs;
CREATE TRIGGER generate_spitex_visits AFTER INSERT OR UPDATE OF
 tenant_id, party_id, title, notes, starts_on, ends_on, weekdays, interval_days, interval_weeks,
 start_time, duration_minutes, arrival_window
 ON spitex_visit_needs FOR EACH ROW EXECUTE FUNCTION generate_spitex_need_visits();

-- Only visits produced by the period trigger get a trusted origin. Imported snapshots
-- and legacy rows stay unclassified until explicitly included in a preview.
CREATE FUNCTION mark_generated_visit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 NEW.visit_origin := jsonb_build_object('date', (NEW.starts_at AT TIME ZONE
  (SELECT time_zone FROM tenants WHERE id=NEW.tenant_id))::date, 'revision', NEW.revision);
 RETURN NEW;
END $$;
CREATE TRIGGER mark_generated_visit BEFORE INSERT ON appointments
 FOR EACH ROW WHEN (NEW.kind = 'spitex' AND NEW.series_id IS NOT NULL AND pg_trigger_depth() > 0)
 EXECUTE FUNCTION mark_generated_visit();
