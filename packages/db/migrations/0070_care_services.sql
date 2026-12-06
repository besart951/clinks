-- Spitex services per visit (KLV Art. 7 Abs. 2 a/b/c): the physician's order for a client, the services staff
-- record on each visit and the month the management closes for billing. Planners (`spitex.read`) see everything;
-- staff see the orders of the clients they visit and their own services, as with their released visits.

CREATE TABLE care_orders (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	party_id uuid NOT NULL REFERENCES parties,
	doctor text NOT NULL DEFAULT '',
	referrer_party_id uuid REFERENCES parties,
	diagnoses text NOT NULL DEFAULT '',
	valid_from date NOT NULL,
	valid_until date NOT NULL CHECK (valid_until >= valid_from),
	assessed_on date,
	-- [{ id, category: 'a' | 'b' | 'c', activity, minutesPerMonth }]
	items jsonb NOT NULL DEFAULT '[]',
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON care_orders (tenant_id, party_id);

CREATE TABLE visit_services (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	appointment_id uuid NOT NULL REFERENCES appointments ON DELETE CASCADE,
	party_id uuid NOT NULL REFERENCES parties,
	user_id uuid NOT NULL REFERENCES users,
	category text NOT NULL CHECK (category IN ('a', 'b', 'c')),
	activity text NOT NULL,
	minutes integer NOT NULL CHECK (minutes BETWEEN 1 AND 600),
	outside_order boolean NOT NULL DEFAULT false,
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON visit_services (tenant_id, appointment_id);
CREATE INDEX ON visit_services (tenant_id, party_id);

CREATE TABLE care_months (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	party_id uuid NOT NULL REFERENCES parties,
	month date NOT NULL CHECK (extract(day FROM month) = 1),
	reason text NOT NULL DEFAULT '',
	released_by uuid REFERENCES users,
	released_at timestamptz,
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (tenant_id, party_id, month)
);

DO $$
DECLARE
	care_table text;
BEGIN
	FOREACH care_table IN ARRAY ARRAY['care_orders', 'visit_services', 'care_months'] LOOP
		EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', care_table);
		EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', care_table);
		EXECUTE format(
			'CREATE POLICY tenant_scope ON %I USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id())',
			care_table
		);
		EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO clinks_app', care_table);
	END LOOP;
END $$;

CREATE FUNCTION plans_spitex() RETURNS boolean LANGUAGE sql STABLE AS $$
	SELECT current_user_id() IS NULL OR EXISTS (
		SELECT 1 FROM sync_access s WHERE s.tenant_id = current_tenant_id() AND s.user_id = current_user_id()
			AND 'spitex.read' = ANY (s.read_permissions))
$$;

-- Whether the current user has a released visit of that client (and may see its order and closed months).
CREATE FUNCTION visits_client(tenant uuid, party uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
	SELECT EXISTS (
		SELECT 1 FROM appointments a JOIN sync_access s ON s.tenant_id = a.tenant_id AND s.user_id = current_user_id()
		WHERE a.tenant_id = tenant AND a.party_id = party AND a.kind = 'spitex'
			AND a.published AND a.assignee_id = current_user_id() AND 'spitex.own.read' = ANY (s.read_permissions))
$$;

-- Orders: planners, or staff with a released visit of that client.
CREATE POLICY visible ON care_orders AS RESTRICTIVE USING (plans_spitex() OR visits_client(tenant_id, party_id));
-- Services: planners, or the person who recorded them.
CREATE POLICY visible ON visit_services AS RESTRICTIVE USING (plans_spitex() OR user_id = current_user_id());
-- Closed months: planners, and staff of that client so the app can lock its recording.
CREATE POLICY visible ON care_months AS RESTRICTIVE USING (plans_spitex() OR visits_client(tenant_id, party_id));

ALTER PUBLICATION powersync ADD TABLE care_orders, visit_services, care_months;
