-- The planner's ordered list is private. Only a marker travels with the already visible appointment.
ALTER TABLE appointments ADD COLUMN reserve_state text CHECK (
  reserve_state IS NULL OR (kind='spitex' AND reserve_state IN ('open','confirmed') AND (reserve_state<>'confirmed' OR assignee_id IS NOT NULL))
);

CREATE TABLE spitex_visit_reserves (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
  source_label text CHECK (length(trim(source_label)) BETWEEN 1 AND 200),
  revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(tenant_id,id),
  FOREIGN KEY(tenant_id,id) REFERENCES appointments(tenant_id,id) ON DELETE CASCADE
);
CREATE TABLE spitex_reserve_candidates (
  id uuid PRIMARY KEY DEFAULT uuidv7(), tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
  appointment_id uuid NOT NULL, user_id uuid NOT NULL, position integer NOT NULL CHECK(position > 0),
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','declined','confirmed')),
  revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(tenant_id,appointment_id) REFERENCES spitex_visit_reserves(tenant_id,id) ON DELETE CASCADE,
  FOREIGN KEY(tenant_id,user_id) REFERENCES memberships(tenant_id,user_id) ON DELETE CASCADE,
  UNIQUE(appointment_id,user_id), UNIQUE(appointment_id,position)
);
CREATE UNIQUE INDEX spitex_one_confirmed_reserve ON spitex_reserve_candidates(appointment_id) WHERE status='confirmed';

CREATE FUNCTION may_manage_spitex_reserve() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT current_user_id() IS NULL OR EXISTS (
    SELECT 1 FROM memberships m JOIN roles r ON (r.tenant_id,r.id)=(m.tenant_id,m.role_id)
    JOIN tenants t ON t.id=m.tenant_id
    WHERE m.tenant_id=current_tenant_id() AND m.user_id=current_user_id() AND m.status='active'
    AND 'spitex'=ANY(t.enabled_modules)
    AND (r.kind='administrator' OR r.permissions @> ARRAY['spitex.read','spitex.write','calendar.write'])
  )
$$;
DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['spitex_visit_reserves','spitex_reserve_candidates'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',tbl);
    EXECUTE format('CREATE POLICY scoped_planner ON %I USING (tenant_id=current_tenant_id() AND may_manage_spitex_reserve())',tbl);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO clinks_app',tbl);
  END LOOP;
END $$;

