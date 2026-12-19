-- The report visit is also the idempotency key. A removed visit must never turn a
-- private reminder into an ordinary task. Keep the opaque ID until tenant deletion.
ALTER TABLE tasks ADD COLUMN report_visit_id uuid, ADD COLUMN report_recipient_id uuid;
CREATE UNIQUE INDEX one_report_task_per_visit ON tasks (tenant_id,report_visit_id) WHERE report_visit_id IS NOT NULL;
ALTER TABLE tasks ADD CONSTRAINT private_report_task CHECK (
    CASE WHEN report_visit_id IS NULL THEN report_recipient_id IS NULL
    ELSE party_id IS NULL AND description='' AND checklist='[]' AND labels='[]' AND
        assignee_ids=CASE WHEN report_recipient_id IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(report_recipient_id) END
    END
);

-- Keep the normal tenant policy. Assignment changes and withdrawn read access must
-- also revoke access before the worker has had a chance to reconcile the task.
CREATE POLICY report_owner ON tasks AS RESTRICTIVE USING (
    report_visit_id IS NULL OR current_user_id() IS NULL OR (
        report_recipient_id=current_user_id() AND EXISTS (
            SELECT FROM appointments a JOIN sync_access s ON a.tenant_id=s.tenant_id AND a.assignee_id=s.user_id
            WHERE a.id=tasks.report_visit_id AND a.tenant_id=tasks.tenant_id
              AND a.kind='spitex' AND s.user_id=current_user_id()
              AND s.read_permissions @> ARRAY['planner.read','calendar.read','spitex.read']::text[]
        )
    )
);
CREATE POLICY keep_report_tasks ON tasks AS RESTRICTIVE FOR DELETE USING (report_visit_id IS NULL OR current_user_id() IS NULL);

-- Worker coordination only, like auth.appointment_reminders. No client identifiers,
-- note text or titles. Each transaction reads the data in the corresponding scope.
CREATE TABLE auth.report_task_checks (
    appointment_id uuid PRIMARY KEY,
    tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
    due_at timestamptz NOT NULL
);
CREATE INDEX report_task_checks_due ON auth.report_task_checks(due_at);

CREATE FUNCTION queue_report_task() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='DELETE' THEN
        IF OLD.kind='spitex' AND EXISTS (SELECT FROM tenants WHERE id=OLD.tenant_id) THEN
            INSERT INTO auth.report_task_checks VALUES(OLD.id,OLD.tenant_id,now())
            ON CONFLICT(appointment_id) DO UPDATE SET due_at=now();
        END IF;
    ELSIF (NEW.kind='spitex' AND NEW.status='done') OR
        (TG_OP='UPDATE' AND OLD.kind='spitex' AND OLD.status='done') THEN
        INSERT INTO auth.report_task_checks VALUES(NEW.id,NEW.tenant_id,
            CASE WHEN TG_OP='INSERT' THEN NEW.ends_at+interval '24 hours' ELSE now() END)
        ON CONFLICT(appointment_id) DO UPDATE SET due_at=EXCLUDED.due_at;
    END IF;
    RETURN NULL;
END $$;
CREATE TRIGGER check_report_visit AFTER INSERT OR DELETE OR UPDATE OF kind,status,party_id,assignee_id,starts_at,ends_at,service
ON appointments FOR EACH ROW EXECUTE FUNCTION queue_report_task();

-- Revisit an open reminder when a late offline note arrives. For unlinked historical
-- entries recheck the client's visits on that local day, without guessing a match.
CREATE FUNCTION queue_report_note() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO auth.report_task_checks
    SELECT a.id,a.tenant_id,now() FROM appointments a JOIN tenants t ON t.id=a.tenant_id
    WHERE a.tenant_id=NEW.tenant_id AND a.kind='spitex' AND a.status='done' AND a.party_id=NEW.party_id
    AND (a.id=NEW.appointment_id OR (NEW.appointment_id IS NULL AND (a.starts_at AT TIME ZONE t.time_zone)::date=NEW.date))
    ON CONFLICT(appointment_id) DO UPDATE SET due_at=now();
    RETURN NULL;
END $$;
CREATE TRIGGER check_report_note AFTER INSERT ON spitex_notes FOR EACH ROW EXECUTE FUNCTION queue_report_note();

ALTER TABLE appointments NO FORCE ROW LEVEL SECURITY;
INSERT INTO auth.report_task_checks
SELECT id,tenant_id,ends_at+interval '24 hours' FROM appointments WHERE kind='spitex' AND status='done';
ALTER TABLE appointments FORCE ROW LEVEL SECURITY;
