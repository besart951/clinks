-- A playlist and video each have one editable draft and may have many immutable publications.
CREATE TABLE media_editorial_assets (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL, scope text NOT NULL, draft jsonb NOT NULL,
 current_version_id uuid, blocked boolean NOT NULL DEFAULT false,
 revision int NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,scope,id), FOREIGN KEY(tenant_id,scope,id) REFERENCES media_assets(tenant_id,scope,id) ON DELETE CASCADE
);
CREATE TABLE media_playlists (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL, scope text NOT NULL, draft jsonb NOT NULL,
 current_version_id uuid, blocked boolean NOT NULL DEFAULT false,
 revision int NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,scope,id), FOREIGN KEY(tenant_id,scope) REFERENCES media_libraries(tenant_id,scope) ON DELETE CASCADE
);
ALTER TABLE media_versions ADD UNIQUE(tenant_id,scope,asset_id,id);
CREATE TABLE media_version_publications (
 id uuid PRIMARY KEY, asset_id uuid NOT NULL, source_version_id uuid NOT NULL, tenant_id uuid NOT NULL, scope text NOT NULL,
 details jsonb NOT NULL, public_listing boolean NOT NULL,free_playback boolean NOT NULL,personal_eligible boolean NOT NULL,package_eligible boolean NOT NULL,
 revision int NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(id<>source_version_id), UNIQUE(tenant_id,scope,id),UNIQUE(tenant_id,scope,asset_id,id),
 FOREIGN KEY(tenant_id,scope,asset_id,id) REFERENCES media_versions(tenant_id,scope,asset_id,id) ON DELETE CASCADE,
 FOREIGN KEY(tenant_id,scope,asset_id,source_version_id) REFERENCES media_versions(tenant_id,scope,asset_id,id)
);
CREATE TABLE media_playlist_versions (
 id uuid PRIMARY KEY,playlist_id uuid NOT NULL,tenant_id uuid NOT NULL, scope text NOT NULL,details jsonb NOT NULL,
 public_listing boolean NOT NULL,free_playback boolean NOT NULL,personal_eligible boolean NOT NULL,package_eligible boolean NOT NULL,
 revision int NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,scope,id), UNIQUE(tenant_id,scope,playlist_id,id), FOREIGN KEY(tenant_id,scope,playlist_id) REFERENCES media_playlists(tenant_id,scope,id) ON DELETE CASCADE
);
CREATE TABLE media_playlist_entries (
 id uuid PRIMARY KEY DEFAULT uuidv7(),playlist_version_id uuid NOT NULL,media_version_id uuid NOT NULL,tenant_id uuid NOT NULL,scope text NOT NULL,
 position int NOT NULL CHECK(position>=0),pause_seconds int NOT NULL CHECK(pause_seconds BETWEEN 0 AND 3600),repetitions int NOT NULL CHECK(repetitions BETWEEN 1 AND 100),
 revision int NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(playlist_version_id,position),FOREIGN KEY(tenant_id,scope,playlist_version_id) REFERENCES media_playlist_versions(tenant_id,scope,id) ON DELETE CASCADE,
 FOREIGN KEY(tenant_id,scope,media_version_id) REFERENCES media_version_publications(tenant_id,scope,id)
);
CREATE INDEX media_playlist_entry_video ON media_playlist_entries(tenant_id,scope,media_version_id);
ALTER TABLE media_editorial_assets ADD FOREIGN KEY (tenant_id,scope,id,current_version_id) REFERENCES media_version_publications(tenant_id,scope,asset_id,id);
ALTER TABLE media_playlists ADD FOREIGN KEY (tenant_id,scope,id,current_version_id) REFERENCES media_playlist_versions(tenant_id,scope,playlist_id,id);
-- #228 replaces this read model when the first personal access grants are introduced.
CREATE VIEW media_current_plan_targets WITH(security_invoker=true) AS
 SELECT NULL::uuid AS tenant_id,NULL::text AS scope,NULL::uuid AS plan_id,NULL::uuid AS media_version_id,NULL::uuid AS playlist_version_id WHERE false;
GRANT SELECT ON media_current_plan_targets TO clinks_app;
CREATE POLICY media_publish_version ON media_versions FOR INSERT WITH CHECK (tenant_id=current_tenant_id() AND media_can(scope,'publish'));
DO $$
DECLARE tbl text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['media_editorial_assets','media_playlists','media_version_publications','media_playlist_versions','media_playlist_entries'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',tbl);
  EXECUTE format('REVOKE ALL ON %I FROM clinks_sync,clinks_app',tbl);
  EXECUTE format('GRANT SELECT,INSERT ON %I TO clinks_app',tbl);
  EXECUTE format('CREATE POLICY media_read ON %I FOR SELECT USING (tenant_id=current_tenant_id() AND (media_can(scope,''edit'') OR media_can(scope,''publish'') OR media_can(scope,''assign'') OR media_can(scope,''sell'')))',tbl);
  IF tbl IN ('media_editorial_assets','media_playlists') THEN
   EXECUTE format('GRANT UPDATE ON %I TO clinks_app',tbl);
   EXECUTE format('CREATE POLICY media_write ON %I FOR INSERT WITH CHECK (tenant_id=current_tenant_id() AND media_can(scope,''edit''))',tbl);
   EXECUTE format('CREATE POLICY media_change ON %I FOR UPDATE USING (tenant_id=current_tenant_id() AND (media_can(scope,''edit'') OR media_can(scope,''publish'')))',tbl);
  ELSE
   EXECUTE format('CREATE POLICY media_publish ON %I FOR INSERT WITH CHECK (tenant_id=current_tenant_id() AND media_can(scope,''publish''))',tbl);
  END IF;
 END LOOP;
END $$;
-- Editors and publishers can independently hold their rights. Guard the columns that share a row.
CREATE FUNCTION check_media_editorial_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.current_version_id IS NOT NULL OR NEW.blocked THEN RAISE insufficient_privilege; END IF;
 ELSE
  IF (NEW.tenant_id,NEW.scope,NEW.id) IS DISTINCT FROM (OLD.tenant_id,OLD.scope,OLD.id)
    OR (NEW.draft IS DISTINCT FROM OLD.draft AND NOT media_can(OLD.scope,'edit'))
    OR ((NEW.current_version_id,NEW.blocked) IS DISTINCT FROM (OLD.current_version_id,OLD.blocked) AND NOT media_can(OLD.scope,'publish'))
  THEN RAISE insufficient_privilege; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_editorial_asset BEFORE INSERT OR UPDATE ON media_editorial_assets FOR EACH ROW EXECUTE FUNCTION check_media_editorial_change();
CREATE TRIGGER protect_editorial_playlist BEFORE INSERT OR UPDATE ON media_playlists FOR EACH ROW EXECUTE FUNCTION check_media_editorial_change();
