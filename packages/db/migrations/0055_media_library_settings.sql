-- One edit revision covers the settings and ordered category list. Categories remain addressable after archival.
CREATE TABLE media_library_settings (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL, scope text NOT NULL,
 display_name text NOT NULL CHECK (length(display_name)<=100),
 internal_library boolean NOT NULL, public_catalog boolean NOT NULL,
 personal_assignments boolean NOT NULL, sales boolean NOT NULL,
 min_days int NOT NULL, default_days int NOT NULL, max_days int NOT NULL,
 revision int NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (1<=min_days AND min_days<=default_days AND default_days<=max_days AND max_days<=3650),
 UNIQUE(tenant_id,scope), FOREIGN KEY(tenant_id,scope,id) REFERENCES media_libraries(tenant_id,scope,id) ON DELETE CASCADE
);
CREATE TABLE media_categories (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL, scope text NOT NULL,
 name text NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120),
 position int NOT NULL CHECK(position>=0), archived boolean NOT NULL, filterable boolean NOT NULL,
 revision int NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,scope,id), FOREIGN KEY(tenant_id,scope) REFERENCES media_libraries(tenant_id,scope) ON DELETE CASCADE
);
CREATE FUNCTION media_manage_settings(area text) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT media_can(area,'edit') AND (current_user_id() IS NULL OR EXISTS (
 SELECT FROM memberships m JOIN roles r ON (r.tenant_id,r.id)=(m.tenant_id,m.role_id)
 WHERE m.tenant_id=current_tenant_id() AND m.user_id=current_user_id() AND m.status='active'
 AND (r.kind='administrator' OR 'settings.manage'=ANY(r.permissions))))
$$;
DO $$
DECLARE tbl text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['media_library_settings','media_categories'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',tbl);
  EXECUTE format('CREATE POLICY read_media_settings ON %I FOR SELECT USING (tenant_id=current_tenant_id() AND (media_can(scope,''edit'') OR media_can(scope,''publish'') OR media_can(scope,''assign'') OR media_can(scope,''sell'')))',tbl);
  EXECUTE format('CREATE POLICY write_media_settings ON %I FOR INSERT WITH CHECK (tenant_id=current_tenant_id() AND media_manage_settings(scope))',tbl);
  EXECUTE format('CREATE POLICY update_media_settings ON %I FOR UPDATE USING (tenant_id=current_tenant_id() AND media_manage_settings(scope)) WITH CHECK (tenant_id=current_tenant_id() AND media_manage_settings(scope))',tbl);
  EXECUTE format('REVOKE ALL ON %I FROM clinks_sync, clinks_app',tbl);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO clinks_app',tbl);
 END LOOP;
END $$;
