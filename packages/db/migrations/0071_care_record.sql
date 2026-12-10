-- The Spitex care record of a client: care goals, the medication plan, vital signs with the client's limits, and
-- wounds with their dressings. Planners (`spitex.read`, writing with `spitex.write`) see everything; staff see the
-- record of the clients they visit in released weeks and add vital signs and wound entries on their own visits.

CREATE TABLE care_goals (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	party_id uuid NOT NULL REFERENCES parties,
	title text NOT NULL,
	measures text NOT NULL DEFAULT '',
	status text NOT NULL DEFAULT 'on_track' CHECK (status IN ('on_track', 'attention', 'reached')),
	note text NOT NULL DEFAULT '',
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON care_goals (tenant_id, party_id);

CREATE TABLE medications (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	party_id uuid NOT NULL REFERENCES parties,
	name text NOT NULL,
	form text NOT NULL DEFAULT '',
	-- Doses as written on the plan («1», «½», «20 E»), empty when none at that time of day.
	dose_morning text NOT NULL DEFAULT '',
	dose_noon text NOT NULL DEFAULT '',
	dose_evening text NOT NULL DEFAULT '',
	dose_night text NOT NULL DEFAULT '',
	as_needed text NOT NULL DEFAULT '',
	handling text NOT NULL DEFAULT 'spitex_prepares' CHECK (handling IN ('spitex_prepares', 'self', 'reserve')),
	prescribed_by text NOT NULL DEFAULT '',
	valid_from date NOT NULL,
	stopped_on date CHECK (stopped_on >= valid_from),
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON medications (tenant_id, party_id);

CREATE TABLE vital_limits (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	party_id uuid NOT NULL REFERENCES parties,
	-- { systolic?: { min?, max? }, diastolic?, pulse?, temperatureTenths?, glucoseTenths?, weightGrams? }
	limits jsonb NOT NULL DEFAULT '{}',
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (tenant_id, party_id)
);

CREATE TABLE vital_signs (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	party_id uuid NOT NULL REFERENCES parties,
	appointment_id uuid REFERENCES appointments ON DELETE SET NULL,
	measured_at timestamptz NOT NULL,
	measured_by uuid NOT NULL REFERENCES users,
	systolic integer CHECK (systolic BETWEEN 40 AND 300),
	diastolic integer CHECK (diastolic BETWEEN 20 AND 200),
	pulse integer CHECK (pulse BETWEEN 20 AND 250),
	weight_grams integer CHECK (weight_grams BETWEEN 1000 AND 400000),
	temperature_tenths integer CHECK (temperature_tenths BETWEEN 300 AND 450),
	glucose_tenths integer CHECK (glucose_tenths BETWEEN 5 AND 500),
	note text NOT NULL DEFAULT '',
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	CHECK (num_nonnulls(systolic, diastolic, pulse, weight_grams, temperature_tenths, glucose_tenths) > 0)
);
CREATE INDEX ON vital_signs (tenant_id, party_id, measured_at);

CREATE TABLE wounds (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	party_id uuid NOT NULL REFERENCES parties,
	location text NOT NULL,
	kind text NOT NULL DEFAULT '',
	since date,
	healed_on date,
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON wounds (tenant_id, party_id);

CREATE TABLE wound_entries (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
	wound_id uuid NOT NULL REFERENCES wounds ON DELETE CASCADE,
	party_id uuid NOT NULL REFERENCES parties,
	appointment_id uuid REFERENCES appointments ON DELETE SET NULL,
	recorded_at timestamptz NOT NULL,
	recorded_by uuid NOT NULL REFERENCES users,
	length_mm integer CHECK (length_mm BETWEEN 0 AND 1000),
	width_mm integer CHECK (width_mm BETWEEN 0 AND 1000),
	condition text NOT NULL DEFAULT '',
	material text NOT NULL DEFAULT '',
	change_every_days integer CHECK (change_every_days BETWEEN 1 AND 30),
	photo_document_id uuid REFERENCES documents ON DELETE SET NULL,
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON wound_entries (tenant_id, wound_id);

DO $$
DECLARE
	record_table text;
BEGIN
	FOREACH record_table IN ARRAY ARRAY['care_goals', 'medications', 'vital_limits', 'vital_signs', 'wounds', 'wound_entries'] LOOP
		EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', record_table);
		EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', record_table);
		EXECUTE format(
			'CREATE POLICY tenant_scope ON %I USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id())',
			record_table
		);
		-- Planners, and staff with a released visit of that client (`visits_client`, 0070).
		EXECUTE format(
			'CREATE POLICY visible ON %I AS RESTRICTIVE USING (plans_spitex() OR visits_client(tenant_id, party_id))',
			record_table
		);
		EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO clinks_app', record_table);
	END LOOP;
END $$;

ALTER PUBLICATION powersync ADD TABLE care_goals, medications, vital_limits, vital_signs, wounds, wound_entries;
