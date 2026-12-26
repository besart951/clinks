ALTER TABLE work_time_accounts
 ADD COLUMN employed_from date,
 ADD COLUMN employed_until date,
 ADD CHECK (employed_until >= employed_from);

CREATE TABLE vacation_requests (
 id uuid PRIMARY KEY,
 tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES users,
 starts_on date NOT NULL,
 ends_on date NOT NULL,
 starts_pm boolean NOT NULL,
 ends_am boolean NOT NULL,
 note text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','withdrawn','cancelled')),
 reason text NOT NULL DEFAULT '',
 decided_by uuid REFERENCES users,
 decided_at timestamptz,
 revision integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (ends_on - starts_on BETWEEN 0 AND 365),
 CHECK (starts_on <> ends_on OR NOT (starts_pm AND ends_am)),
 UNIQUE (tenant_id,user_id,id)
);
CREATE INDEX ON vacation_requests(tenant_id,user_id,ends_on);
ALTER TABLE vacation_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE vacation_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON vacation_requests
 USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());
CREATE POLICY own_or_approver ON vacation_requests AS RESTRICTIVE USING (
 current_user_id() IS NULL OR user_id = current_user_id() OR EXISTS (
 SELECT 1 FROM sync_access s WHERE s.tenant_id = vacation_requests.tenant_id AND s.user_id = current_user_id()
 AND 'time.approve' = ANY(s.read_permissions)));
GRANT SELECT, INSERT, UPDATE ON vacation_requests TO clinks_app;
ALTER PUBLICATION powersync ADD TABLE vacation_requests;
ALTER TABLE work_time_days ADD COLUMN vacation_request_id uuid,
 ADD FOREIGN KEY (tenant_id,user_id,vacation_request_id) REFERENCES vacation_requests(tenant_id,user_id,id);
CREATE UNIQUE INDEX vacation_day_once ON work_time_days(tenant_id,user_id,date) WHERE vacation_request_id IS NOT NULL;
