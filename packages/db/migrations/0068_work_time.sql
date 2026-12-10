-- Working time of staff (Zeiterfassung): stamped or entered blocks, the kind of each day, and the week a person
-- hands in for approval. Everyone records and sees their own time (`time.track`); `time.approve` sees the team's
-- and approves weeks. Separate from `time_entries`, the Spitex service minutes per visit.

CREATE TABLE work_time_blocks (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	user_id uuid NOT NULL REFERENCES users,
	-- The calendar day the block counts for, in the tenant's time zone.
	date date NOT NULL,
	starts_at timestamptz NOT NULL,
	-- Empty while the clock runs.
	ends_at timestamptz CHECK (ends_at IS NULL OR ends_at >= starts_at),
	kind text NOT NULL CHECK (kind IN ('work', 'break')),
	note text NOT NULL DEFAULT '',
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON work_time_blocks (tenant_id, user_id, date);

CREATE TABLE work_time_days (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	user_id uuid NOT NULL REFERENCES users,
	date date NOT NULL,
	kind text NOT NULL CHECK (kind IN ('work', 'vacation', 'sick', 'training', 'compensation', 'holiday', 'off')),
	half boolean NOT NULL DEFAULT false,
	note text NOT NULL DEFAULT '',
	-- Expenses and surcharges of the day: [{ id, kind: 'expense' | 'surcharge', label, amount }].
	extras jsonb NOT NULL DEFAULT '[]',
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON work_time_days (tenant_id, user_id, date);

CREATE TABLE work_time_weeks (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	user_id uuid NOT NULL REFERENCES users,
	week_start date NOT NULL CHECK (extract(isodow FROM week_start) = 1),
	status text NOT NULL CHECK (status IN ('submitted', 'approved')),
	decided_by uuid REFERENCES users,
	decided_at timestamptz,
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (tenant_id, user_id, week_start)
);

DO $$
DECLARE
	work_table text;
BEGIN
	FOREACH work_table IN ARRAY ARRAY['work_time_blocks', 'work_time_days', 'work_time_weeks'] LOOP
		EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', work_table);
		EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', work_table);
		EXECUTE format(
			'CREATE POLICY tenant_scope ON %I USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id())',
			work_table
		);
		-- Own rows, or everyone's for approvers. Jobs without a user keep the tenant-wide view.
		EXECUTE format(
			'CREATE POLICY own_or_approver ON %I AS RESTRICTIVE USING (
				current_user_id() IS NULL OR user_id = current_user_id() OR EXISTS (
					SELECT 1 FROM sync_access s WHERE s.tenant_id = %I.tenant_id AND s.user_id = current_user_id()
						AND ''time.approve'' = ANY (s.read_permissions)))',
			work_table, work_table
		);
		EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO clinks_app', work_table);
	END LOOP;
END $$;
ALTER PUBLICATION powersync ADD TABLE work_time_blocks, work_time_days, work_time_weeks;

-- Both permissions are rights of their own (not `.read`), but they decide what syncs: carry them along.
CREATE OR REPLACE VIEW membership_sync_permissions WITH (security_invoker=true) AS
 SELECT m.id,m.tenant_id,m.user_id,ARRAY(SELECT permission FROM unnest(r.permissions) permission
 WHERE (permission LIKE '%.read' AND (split_part(permission,'.',1) IN ('audit','documents','contacts','calendar')
 OR split_part(permission,'.',1)=ANY(t.enabled_modules)))
 OR (permission='booking.manage' AND 'physio'=ANY(t.enabled_modules))
 OR permission IN ('time.track','time.approve')) AS read_permissions
 FROM memberships m JOIN roles r ON r.id=m.role_id AND r.tenant_id=m.tenant_id
 JOIN tenants t ON t.id=m.tenant_id WHERE m.status='active';

-- Every member records their own time; administrators also approve.
ALTER TABLE roles NO FORCE ROW LEVEL SECURITY;
ALTER TABLE memberships NO FORCE ROW LEVEL SECURITY;
ALTER TABLE tenants NO FORCE ROW LEVEL SECURITY;
ALTER TABLE sync_access NO FORCE ROW LEVEL SECURITY;
UPDATE roles SET permissions = permissions || ARRAY['time.track']
	WHERE NOT permissions @> ARRAY['time.track'];
UPDATE roles SET permissions = permissions || ARRAY['time.approve']
	WHERE kind = 'administrator' AND NOT permissions @> ARRAY['time.approve'];
INSERT INTO sync_access SELECT * FROM membership_sync_permissions
	ON CONFLICT (id) DO UPDATE SET read_permissions = EXCLUDED.read_permissions;
ALTER TABLE roles FORCE ROW LEVEL SECURITY;
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
ALTER TABLE sync_access FORCE ROW LEVEL SECURITY;
