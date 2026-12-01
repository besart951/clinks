-- Each booking operation runs as clinks_app with an explicit tenant scope.
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE booking_settings (
 tenant_id uuid PRIMARY KEY REFERENCES tenants ON DELETE CASCADE,
 id uuid NOT NULL UNIQUE CHECK (id=tenant_id), UNIQUE (tenant_id, id),
 enabled boolean NOT NULL DEFAULT false,
 slug text CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$'),
 public_token text NOT NULL UNIQUE CHECK (length(public_token) >= 32),
 approval_mode text NOT NULL DEFAULT 'instant' CHECK (approval_mode IN ('instant','manual')),
 slot_step_minutes smallint NOT NULL DEFAULT 15 CHECK (slot_step_minutes IN (5,10,15,20,30,60)),
 min_notice_minutes integer NOT NULL DEFAULT 240 CHECK (min_notice_minutes BETWEEN 0 AND 43200),
 max_horizon_days smallint NOT NULL DEFAULT 60 CHECK (max_horizon_days BETWEEN 1 AND 365),
 cancellation_cutoff_hours smallint NOT NULL DEFAULT 24 CHECK (cancellation_cutoff_hours BETWEEN 0 AND 168),
 require_birthday boolean NOT NULL DEFAULT false,
 canton text CHECK (canton IN ('AG','AI','AR','BE','BL','BS','FR','GE','GL','GR','JU','LU','NE','NW','OW','SG','SH','SO','SZ','TG','TI','UR','VD','VS','ZG','ZH')),
 auto_block_canton_holidays boolean NOT NULL DEFAULT true,
 public_phone text NOT NULL DEFAULT '', intro_text text NOT NULL DEFAULT '', cancellation_policy_text text NOT NULL DEFAULT '', privacy_policy_url text NOT NULL DEFAULT '',
 default_contract_template_id uuid,
 max_open_bookings_per_email smallint NOT NULL DEFAULT 9 CHECK (max_open_bookings_per_email BETWEEN 1 AND 30),
 notify_emails jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(notify_emails)='array'),
 revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX booking_settings_slug_uidx ON booking_settings(slug) WHERE slug IS NOT NULL;
DO $$ BEGIN
 IF to_regclass('public.contract_templates') IS NULL THEN
  ALTER TABLE physio_contract_templates ADD UNIQUE(tenant_id,id);
  ALTER TABLE booking_settings ADD CONSTRAINT booking_settings_default_template_fk FOREIGN KEY(tenant_id,default_contract_template_id)
   REFERENCES physio_contract_templates(tenant_id,id) ON DELETE SET NULL (default_contract_template_id);
 ELSE
  ALTER TABLE booking_settings ADD CONSTRAINT booking_settings_default_template_fk FOREIGN KEY(tenant_id,default_contract_template_id)
   REFERENCES contract_templates(tenant_id,id) ON DELETE SET NULL (default_contract_template_id);
 END IF;
END $$;

-- Only this routing projection can be consulted before knowing the tenant.
CREATE TABLE auth.booking_public_routes (
 tenant_id uuid PRIMARY KEY REFERENCES tenants ON DELETE CASCADE, slug text UNIQUE, public_token text NOT NULL UNIQUE,
 enabled boolean NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE auth.booking_public_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth.booking_public_routes FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_routing ON auth.booking_public_routes
 USING (tenant_id=current_tenant_id()) WITH CHECK (tenant_id=current_tenant_id());
CREATE POLICY public_lookup ON auth.booking_public_routes FOR SELECT
 USING (enabled AND current_tenant_id() IS NULL);
CREATE FUNCTION sync_booking_public_route() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN DELETE FROM auth.booking_public_routes WHERE tenant_id=OLD.tenant_id;
 ELSE INSERT INTO auth.booking_public_routes(tenant_id,slug,public_token,enabled)
   VALUES(NEW.tenant_id,NEW.slug,NEW.public_token,NEW.enabled)
   ON CONFLICT(tenant_id) DO UPDATE SET slug=excluded.slug,public_token=excluded.public_token,enabled=excluded.enabled,updated_at=now();
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER booking_routing AFTER INSERT OR UPDATE OF slug,public_token,enabled OR DELETE ON booking_settings
 FOR EACH ROW EXECUTE FUNCTION sync_booking_public_route();

CREATE TABLE booking_types (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE, UNIQUE(tenant_id,id),
 name text NOT NULL, description text NOT NULL DEFAULT '', service text CHECK (service IN ('initial','general','complex','home')),
 duration_minutes smallint NOT NULL CHECK (duration_minutes BETWEEN 10 AND 240),
 buffer_before_minutes smallint NOT NULL DEFAULT 0 CHECK (buffer_before_minutes BETWEEN 0 AND 60),
 buffer_after_minutes smallint NOT NULL DEFAULT 0 CHECK (buffer_after_minutes BETWEEN 0 AND 60),
 color text NOT NULL DEFAULT 'emerald', online_bookable boolean NOT NULL DEFAULT true, allow_series boolean NOT NULL DEFAULT false,
 max_series_count smallint NOT NULL DEFAULT 1 CHECK (max_series_count BETWEEN 1 AND 12 AND (allow_series OR max_series_count=1)),
 position integer NOT NULL DEFAULT 0, archived boolean NOT NULL DEFAULT false,
 revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE booking_type_assignees (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE, UNIQUE(tenant_id,id),
 booking_type_id uuid NOT NULL, user_id uuid NOT NULL, UNIQUE(tenant_id,booking_type_id,user_id),
 FOREIGN KEY(tenant_id,booking_type_id) REFERENCES booking_types(tenant_id,id) ON DELETE CASCADE,
 FOREIGN KEY(tenant_id,user_id) REFERENCES memberships(tenant_id,user_id) ON DELETE CASCADE,
 revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE availability_rules (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE, UNIQUE(tenant_id,id),
 user_id uuid NOT NULL, FOREIGN KEY(tenant_id,user_id) REFERENCES memberships(tenant_id,user_id) ON DELETE CASCADE,
 weekday smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7),
 start_minute smallint NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
 end_minute smallint NOT NULL CHECK (end_minute>start_minute AND end_minute<=1440),
 valid_from date, valid_until date CHECK (valid_until>=valid_from), bookable_online boolean NOT NULL DEFAULT true,
 revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX availability_rules_weekday ON availability_rules(tenant_id,weekday,user_id);
CREATE TABLE availability_overrides (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE, UNIQUE(tenant_id,id),
 user_id uuid, FOREIGN KEY(tenant_id,user_id) REFERENCES memberships(tenant_id,user_id) ON DELETE CASCADE,
 kind text NOT NULL CHECK (kind IN ('vacation','absence','practice_holiday','public_holiday','custom_hours')),
 starts_on date NOT NULL, ends_on date NOT NULL CHECK (ends_on>=starts_on),
 start_minute smallint, end_minute smallint, label text NOT NULL DEFAULT '',
 CHECK ((start_minute IS NULL AND end_minute IS NULL) OR (start_minute IS NOT NULL AND end_minute IS NOT NULL AND start_minute>=0 AND end_minute>start_minute AND end_minute<=1440)),
 CHECK (kind NOT IN ('practice_holiday','public_holiday') OR user_id IS NULL),
 revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX availability_overrides_dates ON availability_overrides(tenant_id,starts_on,ends_on);

CREATE TABLE auth.booking_holds (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE, UNIQUE(tenant_id,id),
 booking_type_id uuid NOT NULL, FOREIGN KEY(tenant_id,booking_type_id) REFERENCES booking_types(tenant_id,id),
 slots jsonb NOT NULL, email_normalized text NOT NULL, payload_json jsonb NOT NULL,
 otp_hash bytea NOT NULL CHECK (octet_length(otp_hash)=32),
 otp_attempts smallint NOT NULL DEFAULT 0, otp_resend_count smallint NOT NULL DEFAULT 0,
 last_sent_at timestamptz NOT NULL DEFAULT now(), ip_hash text, expires_at timestamptz NOT NULL, consumed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX booking_holds_by_email ON auth.booking_holds(tenant_id,email_normalized,expires_at);
CREATE TABLE auth.booking_slot_reservations (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE, assignee_id uuid NOT NULL,
 FOREIGN KEY(tenant_id,assignee_id) REFERENCES memberships(tenant_id,user_id) ON DELETE CASCADE,
 hold_id uuid, FOREIGN KEY(tenant_id,hold_id) REFERENCES auth.booking_holds(tenant_id,id) ON DELETE CASCADE,
 appointment_id uuid, FOREIGN KEY(tenant_id,appointment_id) REFERENCES appointments(tenant_id,id) ON DELETE CASCADE,
 CHECK ((hold_id IS NOT NULL) <> (appointment_id IS NOT NULL)),
 effective_start timestamptz NOT NULL, effective_end timestamptz NOT NULL CHECK (effective_end>effective_start),
 expires_at timestamptz, released_at timestamptz, CHECK ((hold_id IS NULL) = (expires_at IS NULL)),
 EXCLUDE USING gist (tenant_id WITH =,assignee_id WITH =,tstzrange(effective_start,effective_end,'[)') WITH &&) WHERE (released_at IS NULL)
);
CREATE INDEX booking_slot_reservations_expired_holds_idx ON auth.booking_slot_reservations(tenant_id,expires_at)
 WHERE hold_id IS NOT NULL AND released_at IS NULL;
CREATE INDEX booking_slot_reservations_hold ON auth.booking_slot_reservations(tenant_id,hold_id) WHERE hold_id IS NOT NULL;
CREATE INDEX booking_slot_reservations_visit ON auth.booking_slot_reservations(tenant_id,appointment_id) WHERE appointment_id IS NOT NULL;

ALTER TABLE appointments
 ADD COLUMN booking_type_id uuid,
 ADD FOREIGN KEY(tenant_id,booking_type_id) REFERENCES booking_types(tenant_id,id) ON DELETE SET NULL (booking_type_id),
 ADD COLUMN booking_source text NOT NULL DEFAULT 'internal' CHECK (booking_source IN ('internal','online')),
 ADD COLUMN booking_approval_status text CHECK (booking_approval_status IN ('pending','approved','declined')),
 ADD COLUMN booking_meta jsonb;
ALTER TABLE auth.one_time_tokens ADD COLUMN appointment_id uuid, ADD COLUMN series_id uuid,
 ADD FOREIGN KEY(tenant_id,appointment_id) REFERENCES appointments(tenant_id,id) ON DELETE CASCADE;

-- Preserve other token purposes even when independent feature migrations are applied in the opposite order.
DO $$ DECLARE existing text;
BEGIN
 SELECT pg_get_constraintdef(oid) INTO STRICT existing FROM pg_constraint
 WHERE conrelid='auth.one_time_tokens'::regclass AND conname='one_time_tokens_purpose_check';
 ALTER TABLE auth.one_time_tokens DROP CONSTRAINT one_time_tokens_purpose_check;
 EXECUTE 'ALTER TABLE auth.one_time_tokens ADD CONSTRAINT one_time_tokens_purpose_check CHECK ('
    || substring(existing FROM 8 FOR length(existing)-8) || ' OR purpose=''booking_manage'')';
END $$;

CREATE FUNCTION bump_booking_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.revision := OLD.revision + 1; NEW.updated_at := now(); RETURN NEW; END $$;

DO $$ DECLARE tbl regclass;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['booking_settings'::regclass,'booking_types','booking_type_assignees','availability_rules','availability_overrides',
                              'auth.booking_holds','auth.booking_slot_reservations'] LOOP
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY',tbl);
  EXECUTE format('CREATE POLICY tenant_isolation ON %s USING (tenant_id=current_tenant_id()) WITH CHECK (tenant_id=current_tenant_id())',tbl);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON %s TO clinks_app',tbl);
  IF tbl NOT IN ('auth.booking_holds'::regclass,'auth.booking_slot_reservations'::regclass) THEN
   EXECUTE format('CREATE TRIGGER booking_revision BEFORE UPDATE ON %s FOR EACH ROW EXECUTE FUNCTION bump_booking_revision()',tbl);
  END IF;
 END LOOP;
END $$;
ALTER PUBLICATION powersync ADD TABLE booking_settings,booking_types,booking_type_assignees,availability_rules,availability_overrides;

-- Only managers in a workspace with Physio enabled may receive the booking configuration stream.
CREATE OR REPLACE VIEW membership_sync_permissions WITH (security_invoker=true) AS
 SELECT m.id,m.tenant_id,m.user_id,ARRAY(SELECT permission FROM unnest(r.permissions) permission
 WHERE (permission LIKE '%.read' AND (split_part(permission,'.',1) IN ('audit','documents','contacts','calendar')
 OR split_part(permission,'.',1)=ANY(t.enabled_modules)))
 OR (permission='booking.manage' AND 'physio'=ANY(t.enabled_modules))) AS read_permissions
 FROM memberships m JOIN roles r ON r.id=m.role_id AND r.tenant_id=m.tenant_id
 JOIN tenants t ON t.id=m.tenant_id WHERE m.status='active';
DO $$ DECLARE workspace uuid;
BEGIN
 ALTER TABLE tenants NO FORCE ROW LEVEL SECURITY;
 FOR workspace IN SELECT id FROM tenants LOOP
  PERFORM set_config('app.tenant_id',workspace::text,true);
  UPDATE roles SET permissions=array_append(permissions,'booking.manage')
   WHERE (kind='administrator' OR template IN ('physio.lead','physio.reception')) AND NOT ('booking.manage'=ANY(permissions));
 END LOOP;
 ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
END $$;
