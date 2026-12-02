-- Staff media administration is tenant- and product-specific. Patient playback uses a separate grant.
CREATE FUNCTION media_can(area text, action text) RETURNS boolean
LANGUAGE sql STABLE AS $$
 SELECT area IN ('physio', 'spitex') AND action IN ('edit','publish','assign','sell') AND EXISTS (
   SELECT FROM tenants t WHERE t.id=current_tenant_id() AND area=ANY(t.enabled_modules) AND t.plan='business'
     AND (current_user_id() IS NULL OR EXISTS (
       SELECT FROM memberships m JOIN roles r ON (r.tenant_id,r.id)=(m.tenant_id,m.role_id)
       WHERE m.tenant_id=t.id AND m.user_id=current_user_id() AND m.status='active'
         AND (r.kind='administrator' OR concat(area,'.media.',action)=ANY(r.permissions))
     ))
 )
$$;

CREATE TABLE media_libraries (
 id uuid PRIMARY KEY DEFAULT uuidv7(),
 tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
 scope text NOT NULL CHECK(scope IN ('physio','spitex')),
 revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,scope), UNIQUE(tenant_id,scope,id)
);
-- Existing and future tenants have stable library identities even while a module is disabled.
INSERT INTO media_libraries (tenant_id, scope)
 SELECT t.id, a.scope FROM tenants t CROSS JOIN (VALUES ('physio'),('spitex')) AS a(scope);
CREATE FUNCTION initialize_media_libraries() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog AS $$
BEGIN
 INSERT INTO public.media_libraries(tenant_id,scope) VALUES (NEW.id,'physio'),(NEW.id,'spitex');
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION initialize_media_libraries() FROM PUBLIC;
CREATE TRIGGER initialize_media_libraries AFTER INSERT ON tenants FOR EACH ROW EXECUTE FUNCTION initialize_media_libraries();

CREATE TABLE media_assets (
 id uuid PRIMARY KEY DEFAULT uuidv7(), tenant_id uuid NOT NULL, scope text NOT NULL, library_id uuid NOT NULL,
 revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,scope,id),
 FOREIGN KEY(tenant_id,scope,library_id) REFERENCES media_libraries(tenant_id,scope,id) ON DELETE CASCADE
);

-- A version is inserted only after its content is ready and cannot be overwritten. Jobs live separately.
CREATE TABLE media_versions (
 id uuid PRIMARY KEY DEFAULT uuidv7(), tenant_id uuid NOT NULL, scope text NOT NULL, asset_id uuid NOT NULL,
 title text NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 240),
 language text NOT NULL CHECK(length(trim(language)) BETWEEN 2 AND 35),
 duration_seconds integer NOT NULL CHECK(duration_seconds > 0),
 revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,scope,id),
 FOREIGN KEY(tenant_id,scope,asset_id) REFERENCES media_assets(tenant_id,scope,id) ON DELETE CASCADE
);
CREATE INDEX media_versions_asset ON media_versions(tenant_id,scope,asset_id);

-- Internal provider references are never returned through editorial or viewer DTOs.
CREATE TABLE auth.media_sources (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL, scope text NOT NULL,
 provider text NOT NULL CHECK(length(trim(provider)) BETWEEN 1 AND 80),
 provider_ref text NOT NULL CHECK(length(trim(provider_ref)) BETWEEN 1 AND 1024),
 revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(provider, provider_ref),
 FOREIGN KEY(tenant_id,scope,id) REFERENCES media_versions(tenant_id,scope,id) ON DELETE CASCADE
);

DO $$
DECLARE tbl regclass;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['media_libraries'::regclass,'media_assets'::regclass,'media_versions'::regclass,'auth.media_sources'::regclass] LOOP
   EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY',tbl);
   EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY',tbl);
   EXECUTE format('REVOKE ALL ON %s FROM clinks_app, clinks_sync',tbl);
   EXECUTE format('GRANT SELECT ON %s TO clinks_app',tbl);
   IF tbl='auth.media_sources'::regclass THEN
     EXECUTE format('CREATE POLICY media_internal ON %s FOR SELECT USING (tenant_id=current_tenant_id() AND current_user_id() IS NULL AND media_can(scope,''edit''))',tbl);
   ELSE
     EXECUTE format('CREATE POLICY media_staff ON %s FOR SELECT USING (tenant_id=current_tenant_id() AND (media_can(scope,''edit'') OR media_can(scope,''publish'') OR media_can(scope,''assign'') OR media_can(scope,''sell'')))',tbl);
   END IF;
   IF tbl<>'media_libraries'::regclass THEN
     EXECUTE format('GRANT INSERT ON %s TO clinks_app',tbl);
     EXECUTE format('CREATE POLICY media_create ON %s FOR INSERT WITH CHECK (tenant_id=current_tenant_id() AND media_can(scope,''edit''))',tbl);
   END IF;
 END LOOP;
END $$;
