-- Yearly time account of a person (Zeitkonto): vacation entitlement, what is carried over from last year and the
-- canton whose public holidays lower the target, and the day the balance starts. Everyone reads their own; `time.approve` reads and sets all.

CREATE TABLE work_time_accounts (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	user_id uuid NOT NULL REFERENCES users,
	year integer NOT NULL CHECK (year BETWEEN 2000 AND 2100),
	-- Days with one decimal place are stored as tenths: 25 days = 250.
	vacation_tenths integer NOT NULL DEFAULT 250 CHECK (vacation_tenths BETWEEN 0 AND 3650),
	carryover_vacation_tenths integer NOT NULL DEFAULT 0 CHECK (carryover_vacation_tenths BETWEEN -3650 AND 3650),
	carryover_minutes integer NOT NULL DEFAULT 0 CHECK (carryover_minutes BETWEEN -100000 AND 100000),
	-- The first day the balance counts (start of employment or of time tracking); empty: the first recorded day.
	starts_on date,
	canton text CHECK (canton IN ('AG','AI','AR','BE','BL','BS','FR','GE','GL','GR','JU','LU','NE','NW','OW','SG','SH','SO','SZ','TG','TI','UR','VD','VS','ZG','ZH')),
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (tenant_id, user_id, year)
);

ALTER TABLE work_time_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE work_time_accounts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON work_time_accounts
	USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());
CREATE POLICY own_or_approver ON work_time_accounts AS RESTRICTIVE USING (
	current_user_id() IS NULL OR user_id = current_user_id() OR EXISTS (
		SELECT 1 FROM sync_access s WHERE s.tenant_id = work_time_accounts.tenant_id AND s.user_id = current_user_id()
			AND 'time.approve' = ANY (s.read_permissions)));
GRANT SELECT, INSERT, UPDATE, DELETE ON work_time_accounts TO clinks_app;
ALTER PUBLICATION powersync ADD TABLE work_time_accounts;
