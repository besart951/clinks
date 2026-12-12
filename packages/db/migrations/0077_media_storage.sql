-- A library preference is independent of existing uploads and published versions.
ALTER TABLE auth.media_uploads ADD COLUMN storage text NOT NULL DEFAULT 's3' CHECK(storage IN ('s3','postgres'));
CREATE TABLE auth.media_targets (
 id uuid PRIMARY KEY DEFAULT uuidv7(), tenant_id uuid NOT NULL, scope text NOT NULL,
 storage text NOT NULL CHECK(storage IN ('s3','postgres')),
 revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,scope), FOREIGN KEY(tenant_id,scope) REFERENCES media_libraries(tenant_id,scope) ON DELETE CASCADE
);
-- Staged upload parts and immutable HLS objects. No binary data in the sync publication.
CREATE TABLE auth.media_blocks (
 id uuid PRIMARY KEY DEFAULT uuidv7(), tenant_id uuid NOT NULL, scope text NOT NULL,
 object_key text NOT NULL, part integer NOT NULL CHECK(part BETWEEN 1 AND 128),
 bytes bytea NOT NULL CHECK(octet_length(bytes) BETWEEN 1 AND 8388608),
 revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,scope,object_key,part),
 FOREIGN KEY(tenant_id,scope) REFERENCES media_libraries(tenant_id,scope) ON DELETE CASCADE
);
-- A version can have exactly one mirror, always opposite its immutable source.
CREATE TABLE auth.media_copies (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL, scope text NOT NULL,
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','ready','failed')),
 completed integer NOT NULL DEFAULT 0, total integer NOT NULL DEFAULT 0, lease uuid, lease_until timestamptz,
 revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant_id,scope,id) REFERENCES media_versions(tenant_id,scope,id) ON DELETE CASCADE
);
DO $$
DECLARE tbl regclass;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['auth.media_targets'::regclass,'auth.media_blocks'::regclass,'auth.media_copies'::regclass] LOOP
   EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY',tbl);
   EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY',tbl);
   EXECUTE format('REVOKE ALL ON %s FROM clinks_sync,clinks_app',tbl);
   EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %s TO clinks_app',tbl);
   EXECUTE format('CREATE POLICY media_storage_scope ON %s USING(tenant_id=current_tenant_id() AND (current_user_id() IS NULL OR media_can(scope,''edit'')))',tbl);
 END LOOP;
END $$;
GRANT DELETE ON auth.media_blocks TO clinks_app;
CREATE FUNCTION media_copy_due_scopes() RETURNS TABLE(workspace uuid, area text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT DISTINCT tenant_id,scope FROM auth.media_copies WHERE status='queued' OR status='running' AND lease_until<=now()
$$;
REVOKE ALL ON FUNCTION media_copy_due_scopes() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION media_copy_due_scopes() TO clinks_app;
