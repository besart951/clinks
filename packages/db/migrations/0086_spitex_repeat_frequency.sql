-- Existing weekday schedules keep their weekly rhythm. Daily intervals have no weekday filter.
ALTER TABLE spitex_visit_needs
	DROP CONSTRAINT spitex_visit_needs_interval_days_check,
	ADD CONSTRAINT spitex_visit_needs_interval_days_check CHECK (interval_days BETWEEN 1 AND 32767),
	ADD COLUMN interval_weeks smallint CHECK (interval_weeks > 0),
	ADD CONSTRAINT spitex_visit_needs_one_interval CHECK (interval_days IS NULL OR interval_weeks IS NULL);

CREATE OR REPLACE FUNCTION generate_spitex_need_visits() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	zone text;
	first_monday date;
BEGIN
	IF TG_OP = 'UPDATE' THEN
		IF current_setting('clinks.merging_party', true) = 'on'
			AND (to_jsonb(NEW) - ARRAY['party_id', 'revision', 'updated_at'])
				= (to_jsonb(OLD) - ARRAY['party_id', 'revision', 'updated_at']) THEN
			RETURN NEW;
		END IF;
		IF NEW.party_id <> OLD.party_id OR NEW.tenant_id <> OLD.tenant_id THEN
			RAISE EXCEPTION 'A need belongs to one client' USING ERRCODE = '23514';
		END IF;
		IF (to_jsonb(NEW) - ARRAY['revision', 'updated_at']) = (to_jsonb(OLD) - ARRAY['revision', 'updated_at']) THEN
			RETURN NEW;
		END IF;
		IF NEW.starts_on <= OLD.ends_on THEN
			RAISE EXCEPTION 'Planning periods overlap' USING ERRCODE = '23514';
		END IF;
	END IF;
	IF current_setting('clinks.import_visit_snapshot', true) = 'on' THEN
		RETURN NEW;
	END IF;
	SELECT time_zone INTO STRICT zone FROM tenants WHERE id = NEW.tenant_id;
	IF NEW.interval_days IS NULL THEN
		-- The first week containing a selected day on or after starts_on anchors the cycle.
		SELECT date_trunc('week', min(NEW.starts_on + n)::timestamp)::date INTO first_monday
		FROM generate_series(0, 6) AS days(n)
		WHERE NEW.weekdays @> to_jsonb(extract(isodow FROM NEW.starts_on + n)::int);
	END IF;
	INSERT INTO appointments (id, tenant_id, party_id, series_id, title, notes, kind, status, starts_at, ends_at, arrival_window)
	SELECT uuidv7(), NEW.tenant_id, NEW.party_id, NEW.id, NEW.title, NEW.notes, 'spitex', 'planned',
		slot, slot + make_interval(mins => NEW.duration_minutes), NEW.arrival_window
	FROM generate_series(0, NEW.ends_on - NEW.starts_on, coalesce(NEW.interval_days, 1)) AS offsets(n)
	CROSS JOIN LATERAL (SELECT ((NEW.starts_on + n) + NEW.start_time::time) AT TIME ZONE zone AS slot) AS times
	WHERE NEW.interval_days IS NOT NULL OR (
		NEW.weekdays @> to_jsonb(extract(isodow FROM NEW.starts_on + n)::int)
		AND ((NEW.starts_on + n - first_monday) / 7) % coalesce(NEW.interval_weeks, 1) = 0
	);
	IF NOT FOUND THEN
		RAISE EXCEPTION 'No matching planning day' USING ERRCODE = '23514';
	END IF;
	RETURN NEW;
END $$;
