-- Keep the original bounded planning period. Only an explicit weekly plan rolls forward.
ALTER TABLE spitex_visit_needs ADD COLUMN weekly_plan jsonb
 CHECK (weekly_plan IS NULL OR (interval_days IS NULL AND jsonb_typeof(weekly_plan)='object'
        AND weekly_plan ? 'until'));
CREATE INDEX weekly_treatment_tenant ON spitex_visit_needs(tenant_id,id)
 WHERE weekly_plan IS NOT NULL AND NOT retired;

-- Never let an old client's period extension regenerate a rolling series.
CREATE FUNCTION protect_weekly_period() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.weekly_plan IS NOT NULL AND current_setting('clinks.tour_edit',true) IS DISTINCT FROM 'on'
    AND (NEW.starts_on, NEW.ends_on) IS DISTINCT FROM (OLD.starts_on, OLD.ends_on) THEN
   RAISE EXCEPTION 'Rolling period managed by tour editor' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_weekly_period BEFORE UPDATE OF starts_on,ends_on
 ON spitex_visit_needs FOR EACH ROW EXECUTE FUNCTION protect_weekly_period();

-- The scheduling queue contains no health or appointment data.
CREATE TABLE auth.weekly_plan_queue (
 tenant_id uuid PRIMARY KEY REFERENCES tenants ON DELETE CASCADE,
 check_after timestamptz NOT NULL DEFAULT '-infinity'
);
CREATE INDEX ON auth.weekly_plan_queue(check_after);
ALTER TABLE auth.weekly_plan_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth.weekly_plan_queue FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_queue ON auth.weekly_plan_queue
 USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());
-- Only the scheduler's unscoped scan needs to discover tenants due for a refresh.
CREATE POLICY due_queue ON auth.weekly_plan_queue FOR SELECT TO clinks_app
 USING (current_tenant_id() IS NULL AND current_user_id() IS NULL);
GRANT SELECT, INSERT, UPDATE ON auth.weekly_plan_queue TO clinks_app;
