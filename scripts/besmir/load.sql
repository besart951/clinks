-- Used only by transfer.py, never run alone. All user-visible rows belong to the fixed tenant.
BEGIN ISOLATION LEVEL SERIALIZABLE;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '90s';
SET LOCAL timezone = 'UTC';
SET LOCAL clinks.import_visit_snapshot = 'on';
SELECT pg_advisory_xact_lock(hashtextextended('clinks:besmir:Homecare24',0));
CREATE TEMP TABLE payload_text(raw text) ON COMMIT DROP;
-- TRANSFER PAYLOAD
CREATE TEMP TABLE transfer ON COMMIT DROP AS SELECT convert_from(decode(raw,'base64'),'UTF8')::jsonb AS doc FROM payload_text;
CREATE SCHEMA IF NOT EXISTS clinks_besmir_ops;
REVOKE ALL ON SCHEMA clinks_besmir_ops FROM PUBLIC;
CREATE TABLE IF NOT EXISTS clinks_besmir_ops.receipts(
  tenant_id uuid PRIMARY KEY, package_hash text NOT NULL, source_hash text NOT NULL,
  id_map jsonb NOT NULL, baseline jsonb NOT NULL, written jsonb NOT NULL,
  outcome jsonb NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON clinks_besmir_ops.receipts FROM PUBLIC;

-- No CASCADE, SET NULL or external dependent can silently alter another workflow.
CREATE FUNCTION pg_temp.assert_unreferenced(tbl regclass, keys uuid[]) RETURNS void LANGUAGE plpgsql AS $$
DECLARE f record; predicate text; used boolean;
BEGIN
  IF cardinality(keys)=0 THEN RETURN; END IF;
  IF tbl='public.appointments'::regclass AND EXISTS (
    SELECT FROM public.invoices WHERE appointment_ids ?| keys::text[]
  ) THEN RAISE EXCEPTION 'An invoice refers to an imported visit' USING ERRCODE='23503'; END IF;
  FOR f IN SELECT * FROM pg_constraint WHERE contype='f' AND confrelid=tbl LOOP
    SELECT string_agg(format('c.%I=p.%I',ca.attname,pa.attname),' AND ') INTO predicate
    FROM unnest(f.conkey,f.confkey) AS cols(c,p)
    JOIN pg_attribute ca ON ca.attrelid=f.conrelid AND ca.attnum=cols.c
    JOIN pg_attribute pa ON pa.attrelid=tbl AND pa.attnum=cols.p;
    EXECUTE format('SELECT EXISTS(SELECT FROM %s c JOIN %s p ON %s WHERE p.id=ANY($1))',
                    f.conrelid::regclass,tbl,predicate) INTO used USING keys;
    IF used THEN RAISE EXCEPTION 'Referenced row in %',tbl USING ERRCODE='23503'; END IF;
  END LOOP;
END $$;

CREATE FUNCTION pg_temp.capture(tbl regclass, tenant uuid, keys uuid[]) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE result jsonb;
BEGIN
  EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.id),''[]'') FROM %s r WHERE r.tenant_id=$1 AND r.id=ANY($2)',tbl)
  INTO result USING tenant,keys;
  RETURN result;
END $$;

DO $$
DECLARE
  cfg jsonb := (SELECT doc FROM transfer);
  tenant constant uuid := (cfg->>'tenant')::uuid;
  order_of_tables constant text[] := ARRAY['parties','party_people','party_roles','client_facets','party_addresses',
    'party_contact_points','party_links','spitex_visit_needs','appointments','spitex_visit_reserves'];
  column_sets constant text[] := ARRAY['id,tenant_id,kind,display_name,notes,reminders,archived',
    'id,tenant_id,party_id,first_name,last_name,salutation','id,tenant_id,party_id,role,status',
    'id,tenant_id,party_id,status','id,tenant_id,party_id,context,street,house_number,zip,city,country,extra,is_primary',
    'id,tenant_id,party_id,channel,context,value,label,is_primary','id,tenant_id,party_id,linked_party_id,kind,role,note',
    'id,tenant_id,party_id,title,notes,starts_on,ends_on,weekdays,start_time,duration_minutes,arrival_window',
    'id,tenant_id,party_id,assignee_id,series_id,kind,status,published,title,notes,location,starts_at,ends_at,reserve_state',
    'id,tenant_id,source_label'];
  receipt clinks_besmir_ops.receipts%ROWTYPE;
  prior jsonb := '{}'; written jsonb := '{}'; batch jsonb; actual jsonb; keys uuid[];
  tbl regclass; named text; i int; expected_count int; original_visits int; removed_visits int := 0;
BEGIN
  PERFORM FROM tenants WHERE id=tenant AND name='Homecare24' AND time_zone='Europe/Zurich' FOR UPDATE;
  IF NOT FOUND OR (cfg->>'mode') NOT IN ('apply','rehearse','rollback') THEN
    RAISE EXCEPTION 'Target or mode mismatch'; END IF;
  SELECT * INTO receipt FROM clinks_besmir_ops.receipts WHERE tenant_id=tenant;
  IF FOUND THEN
    IF receipt.package_hash<>cfg->>'hash' THEN RAISE EXCEPTION 'Another transfer was recorded'; END IF;
    -- Compare every inserted row by its post-trigger fingerprint, including revisions.
    FOR i IN REVERSE array_length(order_of_tables,1)..1 LOOP
      named:=order_of_tables[i]; tbl:=('public.'||named)::regclass;
      batch:=coalesce(receipt.written->named,'{}');
      keys:=ARRAY(SELECT jsonb_object_keys(batch)::uuid);
      actual:=pg_temp.capture(tbl,tenant,keys);
      IF jsonb_array_length(actual)<>cardinality(keys) OR EXISTS(
        SELECT FROM jsonb_array_elements(actual) row WHERE batch->>(row->>'id')<>encode(sha256(convert_to(row::text,'UTF8')),'hex')
      ) THEN RAISE EXCEPTION 'Imported target changed: %',named; END IF;
      IF cfg->>'mode'='rollback' THEN
        PERFORM pg_temp.assert_unreferenced(tbl,keys);
        EXECUTE format('DELETE FROM %s WHERE tenant_id=$1 AND id=ANY($2)',tbl) USING tenant,keys;
      END IF;
    END LOOP;
    IF cfg->>'mode'='rollback' THEN
      FOREACH named IN ARRAY order_of_tables LOOP
        tbl:=('public.'||named)::regclass; batch:=coalesce(receipt.baseline->named,'[]');
        IF jsonb_array_length(batch)>0 THEN
          EXECUTE format('INSERT INTO %s SELECT * FROM jsonb_populate_recordset(NULL::%s,$1)',tbl,tbl) USING batch;
          keys:=ARRAY(SELECT (r->>'id')::uuid FROM jsonb_array_elements(batch) r);
          IF pg_temp.capture(tbl,tenant,keys) IS DISTINCT FROM batch THEN RAISE EXCEPTION 'Restore differs: %',named; END IF;
        END IF;
      END LOOP;
      DELETE FROM clinks_besmir_ops.receipts WHERE tenant_id=tenant;
    END IF;
    RETURN;
  END IF;
  IF cfg->>'mode'='rollback' THEN RAISE EXCEPTION 'No completed import to reverse'; END IF;
  IF cfg->>'mode'='apply' AND (cfg->>'blockers')::integer<>0 THEN RAISE EXCEPTION 'Unresolved cases'; END IF;
  -- Existing employee parties, independently entered contacts and membership state are retained.
  IF EXISTS(SELECT FROM jsonb_array_elements(cfg->'staff_checks') s WHERE NOT EXISTS(
    SELECT FROM memberships m JOIN users u ON u.id=m.user_id JOIN roles r ON r.id=m.role_id AND r.tenant_id=m.tenant_id
    WHERE m.tenant_id=tenant AND m.user_id=(s->>'user_id')::uuid AND NOT m.platform_access AND m.status='active'
      AND u.email_verified_at IS NOT NULL AND lower(u.email::text)=s->>'email'
      AND ((s->>'role'='administrator' AND r.kind='administrator') OR
           (s->>'role' IN ('spitex.lead','spitex.planning','spitex.care') AND r.template=s->>'role'))
  )) THEN RAISE EXCEPTION 'Membership changed'; END IF;
  FOR i IN 1..2 LOOP
    named := (ARRAY['parties','appointments'])[i];
    EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_array(id,revision) ORDER BY id),''[]'') FROM public.%I WHERE tenant_id=$1',named)
      INTO actual USING tenant;
    IF actual IS DISTINCT FROM cfg->'baseline'->named THEN RAISE EXCEPTION 'Target changed: %',named; END IF;
  END LOOP;
  SELECT count(*) INTO original_visits FROM appointments WHERE tenant_id=tenant;
  FOREACH named IN ARRAY ARRAY['appointments','party_people','parties'] LOOP
    tbl:=('public.'||named)::regclass;
    keys:=ARRAY(SELECT jsonb_array_elements_text(cfg->'preview'->CASE WHEN named='appointments' THEN 'appointments' ELSE 'parties' END)::uuid);
    batch:=pg_temp.capture(tbl,tenant,keys);
    IF named='appointments' THEN
      removed_visits:=jsonb_array_length(batch);
      IF EXISTS(SELECT FROM jsonb_array_elements(batch) r WHERE r->>'kind'<>'spitex'
        OR (r->>'published')::boolean OR r->>'billed_invoice_id' IS NOT NULL OR r->>'booking_type_id' IS NOT NULL)
      THEN RAISE EXCEPTION 'Preview visit has live dependents'; END IF;
    END IF;
    IF jsonb_array_length(batch)>0 THEN
      keys:=ARRAY(SELECT (r->>'id')::uuid FROM jsonb_array_elements(batch) r);
      PERFORM pg_temp.assert_unreferenced(tbl,keys);
      prior:=jsonb_set(prior,ARRAY[named],batch);
      EXECUTE format('DELETE FROM %s WHERE tenant_id=$1 AND id=ANY($2)',tbl) USING tenant,keys;
    END IF;
  END LOOP;
  FOR i IN 1..array_length(order_of_tables,1) LOOP
    named:=order_of_tables[i]; tbl:=('public.'||named)::regclass; batch:=coalesce(cfg->'tables'->named,'[]');
    IF EXISTS(SELECT FROM jsonb_array_elements(batch) r WHERE (r->>'tenant_id')::uuid IS DISTINCT FROM tenant)
    THEN RAISE EXCEPTION 'Mixed tenants'; END IF;
    EXECUTE format('INSERT INTO %s (%s) SELECT %s FROM jsonb_populate_recordset(NULL::%s,$1)',tbl,column_sets[i],column_sets[i],tbl) USING batch;
    keys:=ARRAY(SELECT (r->>'id')::uuid FROM jsonb_array_elements(batch) r);
    actual:=pg_temp.capture(tbl,tenant,keys);
    IF jsonb_array_length(actual)<>cardinality(keys) THEN RAISE EXCEPTION 'Incomplete table: %',named; END IF;
    IF named='appointments' AND EXISTS(SELECT FROM jsonb_array_elements(actual) r
      WHERE (r->>'published')::bool OR r->>'party_id' IS NULL OR r->>'billed_invoice_id' IS NOT NULL
        OR (r->>'assignee_id' IS NULL AND r->>'reserve_state' IS DISTINCT FROM 'open')) THEN
      RAISE EXCEPTION 'Invalid assignment or published visit'; END IF;
    SELECT coalesce(jsonb_object_agg(r->>'id',encode(sha256(convert_to(r::text,'UTF8')),'hex')),'{}') INTO actual
      FROM jsonb_array_elements(actual) r;
    written:=jsonb_set(written,ARRAY[named],actual);
  END LOOP;
  expected_count:=original_visits-removed_visits+jsonb_array_length(coalesce(cfg->'tables'->'appointments','[]'));
  IF expected_count<>(SELECT count(*) FROM appointments WHERE tenant_id=tenant) THEN RAISE EXCEPTION 'Generated extra visits'; END IF;
  INSERT INTO clinks_besmir_ops.receipts(tenant_id,package_hash,source_hash,id_map,baseline,written,outcome)
    VALUES(tenant,cfg->>'hash',cfg->>'source_hash',cfg->'ids',prior,written,cfg->'counts');
END $$;
