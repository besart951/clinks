-- A confirmed roster belongs to one workspace, staff member and local week.
-- No copy of health data, time entries or customer bookings. Read through the authorised API only.
CREATE TABLE spitex_work_windows (
 id uuid PRIMARY KEY,
 tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
 user_id uuid NOT NULL,
 week_start date NOT NULL CHECK (extract(isodow FROM week_start)=1),
 windows jsonb NOT NULL CHECK (jsonb_typeof(windows)='array' AND jsonb_array_length(windows)<=70),
 revision integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant_id,user_id) REFERENCES memberships(tenant_id,user_id) ON DELETE CASCADE,
 UNIQUE(tenant_id,week_start,user_id)
);
ALTER TABLE spitex_work_windows ENABLE ROW LEVEL SECURITY;
ALTER TABLE spitex_work_windows FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON spitex_work_windows USING(tenant_id=current_tenant_id()) WITH CHECK(tenant_id=current_tenant_id());
CREATE POLICY capacity_team ON spitex_work_windows AS RESTRICTIVE USING (
 EXISTS(SELECT 1 FROM memberships m JOIN roles r ON r.tenant_id=m.tenant_id AND r.id=m.role_id
  WHERE m.tenant_id=spitex_work_windows.tenant_id AND m.user_id=current_user_id()
    AND m.status='active' AND (r.kind='administrator' OR
      (r.permissions @> ARRAY['spitex.read','calendar.read'] AND r.permissions && ARRAY['spitex.release','team.manage','time.approve'])))
) WITH CHECK (
 EXISTS(SELECT 1 FROM memberships m JOIN roles r ON r.tenant_id=m.tenant_id AND r.id=m.role_id
  WHERE m.tenant_id=spitex_work_windows.tenant_id AND m.user_id=current_user_id()
    AND m.status='active' AND (r.kind='administrator' OR
      (r.permissions @> ARRAY['spitex.read','spitex.write','calendar.read','calendar.write'] AND r.permissions && ARRAY['spitex.release','team.manage'])))
);
GRANT SELECT,INSERT,UPDATE ON spitex_work_windows TO clinks_app;
