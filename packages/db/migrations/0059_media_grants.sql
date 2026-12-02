-- Media subscriptions and personal assignments grant access to individual, immutable versions.
CREATE TABLE auth.media_grants(
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL, scope text NOT NULL, viewer_id uuid NOT NULL,
 source text NOT NULL CHECK(source IN ('personal','paid')), source_id uuid NOT NULL,
 media_version_id uuid, playlist_version_id uuid,
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL, revoked_at timestamptz,
 revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(num_nonnulls(media_version_id,playlist_version_id)=1),CHECK(ends_at>starts_at),
 UNIQUE(tenant_id,scope,id),
 UNIQUE NULLS NOT DISTINCT(tenant_id,scope,viewer_id,source,source_id,media_version_id,playlist_version_id),
 FOREIGN KEY(tenant_id,scope,viewer_id) REFERENCES auth.media_viewers(tenant_id,scope,id) ON DELETE CASCADE,
 FOREIGN KEY(tenant_id,scope,media_version_id) REFERENCES media_versions(tenant_id,scope,id),
 FOREIGN KEY(tenant_id,scope,playlist_version_id) REFERENCES media_playlist_versions(tenant_id,scope,id)
);
CREATE INDEX media_grants_active ON auth.media_grants(tenant_id,scope,viewer_id,ends_at) WHERE revoked_at IS NULL;

-- An operation records its exact command after validation; no clinical free text or contact details are accepted.
CREATE TABLE auth.media_grant_operations(
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL, scope text NOT NULL, grant_id uuid NOT NULL,
 actor_id uuid, command jsonb NOT NULL,
 revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant_id,scope,grant_id) REFERENCES auth.media_grants(tenant_id,scope,id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX media_grant_history ON auth.media_grant_operations(tenant_id,scope,grant_id,created_at);
DO $$
DECLARE tbl regclass;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['auth.media_grants'::regclass,'auth.media_grant_operations'::regclass] LOOP
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY',tbl);
  EXECUTE format('REVOKE ALL ON %s FROM clinks_app,clinks_sync',tbl);
  EXECUTE format('GRANT SELECT, INSERT ON %s TO clinks_app',tbl);
  EXECUTE format('CREATE POLICY scoped_media_system ON %s USING (tenant_id=current_tenant_id() AND current_user_id() IS NULL AND media_can(scope,''assign''))',tbl);
 END LOOP;
END $$;
GRANT UPDATE(ends_at,revoked_at,updated_at,revision) ON auth.media_grants TO clinks_app;


-- The editorial API reads these identifiers in an authorized tenant-system transaction.
CREATE OR REPLACE VIEW media_current_plan_targets WITH (security_invoker=true) AS
 SELECT tenant_id,scope,source_id AS plan_id,media_version_id,playlist_version_id
 FROM auth.media_grants WHERE source='personal' AND ends_at>now() AND revoked_at IS NULL;
