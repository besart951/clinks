-- Job rows and staged originals are private to the editing team. A finished job owns one immutable media version.
CREATE TABLE auth.media_uploads (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL, scope text NOT NULL, library_id uuid NOT NULL, asset_id uuid NOT NULL,
 title text NOT NULL, language text NOT NULL, mime text NOT NULL, size_bytes integer NOT NULL CHECK(size_bytes BETWEEN 1 AND 1073741824),
 status text NOT NULL DEFAULT 'uploading' CHECK(status IN ('uploading','queued','processing','failed','ready','expired')),
 part_checksums jsonb NOT NULL DEFAULT '{}'::jsonb, multipart_id text NOT NULL, expires_at timestamptz NOT NULL, lease_id uuid, lease_until timestamptz,
 failure text, attempts integer NOT NULL DEFAULT 0, original_removed boolean NOT NULL DEFAULT false,
 revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant_id,scope,library_id) REFERENCES media_libraries(tenant_id,scope,id) ON DELETE CASCADE,
 FOREIGN KEY(tenant_id,scope,asset_id) REFERENCES media_assets(tenant_id,scope,id) ON DELETE CASCADE
);
CREATE INDEX media_upload_due ON auth.media_uploads (status,updated_at) WHERE status!='ready';
CREATE INDEX media_upload_usage ON auth.media_uploads (tenant_id);
ALTER TABLE auth.media_uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth.media_uploads FORCE ROW LEVEL SECURITY;
CREATE POLICY media_upload_staff ON auth.media_uploads USING(tenant_id=current_tenant_id() AND media_can(scope,'edit'))
 WITH CHECK(tenant_id=current_tenant_id() AND media_can(scope,'edit'));
GRANT SELECT, INSERT, UPDATE ON auth.media_uploads TO clinks_app;
-- A worker discovers due scopes; document data and keys stay inside a tenant transaction.
CREATE FUNCTION media_upload_due_scopes() RETURNS TABLE(workspace uuid, area text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
 SELECT DISTINCT tenant_id,scope FROM auth.media_uploads
 WHERE status='queued' OR status='processing' AND lease_until<=now()
 OR status IN ('uploading','failed') AND expires_at<=now() OR status='expired' AND NOT original_removed
 $$;
REVOKE ALL ON FUNCTION media_upload_due_scopes() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION media_upload_due_scopes() TO clinks_app;

CREATE FUNCTION media_reserved_bytes() RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coalesce(sum(size_bytes),0)::bigint FROM auth.media_uploads WHERE tenant_id=public.current_tenant_id() AND status<>'expired'
$$;
REVOKE ALL ON FUNCTION media_reserved_bytes() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION media_reserved_bytes() TO clinks_app;
