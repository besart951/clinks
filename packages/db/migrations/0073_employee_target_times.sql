-- Target time (Sollzeit, Pensum) with a date it applies from: a new workload counts from its day on, the time
-- accounts and the planning keep the old one for the days before. One entry per person and date.
-- Everyone reads their own; who reads contacts, approves time or manages the team reads all; `team.manage` writes.
-- `employee_facets.weekly_target_minutes` stays for older clients; the history below replaces it.

CREATE TABLE employee_target_times (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	user_id uuid NOT NULL REFERENCES users,
	valid_from date NOT NULL,
	weekly_target_minutes integer NOT NULL CHECK (weekly_target_minutes BETWEEN 1 AND 3600),
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (tenant_id, user_id, valid_from)
);

ALTER TABLE employee_target_times ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON employee_target_times
	USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());
CREATE POLICY own_or_team ON employee_target_times AS RESTRICTIVE USING (
	current_user_id() IS NULL OR user_id = current_user_id() OR EXISTS (
		SELECT 1 FROM sync_access s WHERE s.tenant_id = employee_target_times.tenant_id AND s.user_id = current_user_id()
			AND s.read_permissions && ARRAY['contacts.read', 'time.approve', 'team.manage']));
GRANT SELECT, INSERT, UPDATE, DELETE ON employee_target_times TO clinks_app;
ALTER PUBLICATION powersync ADD TABLE employee_target_times;

-- The target each person has today becomes their first entry: from the start of their time account, else from
-- 1 January. Before the first entry the first one applies, so earlier years keep counting as they did.
-- The owner reads and writes across tenants here, so the policies stay off for it until the copy is done.
ALTER TABLE employee_facets NO FORCE ROW LEVEL SECURITY;
ALTER TABLE work_time_accounts NO FORCE ROW LEVEL SECURITY;
INSERT INTO employee_target_times (id, tenant_id, user_id, valid_from, weekly_target_minutes)
SELECT DISTINCT ON (f.tenant_id, f.user_id)
	uuidv7(), f.tenant_id, f.user_id,
	coalesce(
		(SELECT min(a.starts_on) FROM work_time_accounts a WHERE a.tenant_id = f.tenant_id AND a.user_id = f.user_id),
		date_trunc('year', now())::date
	),
	f.weekly_target_minutes
FROM employee_facets f
WHERE f.user_id IS NOT NULL AND f.weekly_target_minutes BETWEEN 1 AND 3600
ORDER BY f.tenant_id, f.user_id, f.updated_at DESC;

ALTER TABLE employee_facets FORCE ROW LEVEL SECURITY;
ALTER TABLE work_time_accounts FORCE ROW LEVEL SECURITY;
ALTER TABLE employee_target_times FORCE ROW LEVEL SECURITY;
