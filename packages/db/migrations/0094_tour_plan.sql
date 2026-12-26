-- Use the trusted visit_origin from 0093 for both the rule and the tour editor.
ALTER TABLE spitex_visit_needs ADD COLUMN service text, ADD COLUMN retired boolean NOT NULL DEFAULT false;
ALTER TABLE appointments ADD COLUMN plan_withdrawn boolean NOT NULL DEFAULT false;

-- Rule-only updates and batches reconciled by the tour editor must not generate duplicates.
DROP TRIGGER generate_spitex_visits ON spitex_visit_needs;
CREATE TRIGGER generate_spitex_visits AFTER INSERT OR UPDATE OF
 tenant_id, party_id, title, notes, starts_on, ends_on, weekdays, interval_days, interval_weeks,
 start_time, duration_minutes, arrival_window
 ON spitex_visit_needs FOR EACH ROW
 WHEN (current_setting('clinks.tour_edit',true) IS DISTINCT FROM 'on')
 EXECUTE FUNCTION generate_spitex_need_visits();
