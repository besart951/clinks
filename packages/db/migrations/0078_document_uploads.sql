-- The byte limit is a server-side setting, separately adjustable for each workspace.
ALTER TABLE tenants ADD COLUMN document_quota_bytes bigint NOT NULL DEFAULT 1073741824
 CHECK (document_quota_bytes BETWEEN 0 AND 9007199254740991);

-- Only a reference to an immutable stored version survives removal. Never copy the file body.
CREATE TABLE document_trash (
 id uuid PRIMARY KEY,
 tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
 revision integer NOT NULL DEFAULT 1,
 name text NOT NULL,
 folder_id uuid,
 version_id uuid NOT NULL,
 uploaded_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX document_trash_tenant ON document_trash (tenant_id, created_at DESC);
ALTER TABLE document_trash ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_trash FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON document_trash USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());
GRANT SELECT, INSERT, DELETE ON document_trash TO clinks_app;

CREATE FUNCTION keep_document_reference() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP = 'DELETE' THEN
  IF OLD.data_url LIKE 'version:%' AND NOT OLD.locked AND EXISTS (SELECT 1 FROM tenants WHERE id = OLD.tenant_id) THEN
   INSERT INTO document_trash(id, tenant_id, name, folder_id, version_id, uploaded_by)
   VALUES(OLD.id, OLD.tenant_id, OLD.name, OLD.folder_id, substring(OLD.data_url FROM 9)::uuid, OLD.uploaded_by);
  END IF;
 ELSE
  DELETE FROM document_trash WHERE tenant_id = NEW.tenant_id AND id = NEW.id;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER document_trash_change AFTER DELETE OR INSERT ON documents
 FOR EACH ROW EXECUTE FUNCTION keep_document_reference();
