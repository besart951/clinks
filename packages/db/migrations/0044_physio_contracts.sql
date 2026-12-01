-- Online-only clinical records. Neither the publication nor the generic Documents module exposes their contents.
CREATE TABLE physio_contract_templates (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
 title text NOT NULL, body text NOT NULL, revision integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX physio_contract_templates_workspace ON physio_contract_templates (tenant_id);
CREATE TABLE physio_contracts (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
 party_id uuid NOT NULL, title text NOT NULL, body text NOT NULL, practice_name text NOT NULL, patient_name text NOT NULL,
 locale text NOT NULL CHECK(locale IN ('de-CH','en-US')), expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), revision integer NOT NULL DEFAULT 1,
 revoked_at timestamptz, signed_at timestamptz, pdf bytea, sha256 text,
 FOREIGN KEY (tenant_id,party_id) REFERENCES parties(tenant_id,id),
 CHECK ((signed_at IS NULL AND pdf IS NULL AND sha256 IS NULL) OR
   (signed_at IS NOT NULL AND revoked_at IS NULL AND pdf IS NOT NULL AND octet_length(pdf) BETWEEN 1 AND 2097152 AND sha256 IS NOT NULL AND sha256 ~ '^[0-9a-f]{64}$'))
);
CREATE INDEX physio_contracts_patient ON physio_contracts (tenant_id,party_id,created_at DESC);
DO $$
DECLARE tbl text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['physio_contract_templates','physio_contracts'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',tbl);
  EXECUTE format('CREATE POLICY tenant_scope ON %I USING (tenant_id=current_tenant_id() AND (current_user_id() IS NULL OR EXISTS
  (SELECT 1 FROM sync_access s WHERE s.tenant_id=%I.tenant_id AND s.user_id=current_user_id() AND ''physio.read''=ANY(s.read_permissions)))) WITH CHECK(tenant_id=current_tenant_id())',tbl,tbl);
 END LOOP;
END $$;

-- Only the owning patient pointer may move during an authorized duplicate merge. The original identity in the PDF stays intact.
CREATE FUNCTION keep_physio_contract_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.id,NEW.tenant_id,NEW.title,NEW.body,NEW.practice_name,NEW.patient_name,NEW.locale,NEW.expires_at,NEW.created_at)
 IS DISTINCT FROM (OLD.id,OLD.tenant_id,OLD.title,OLD.body,OLD.practice_name,OLD.patient_name,OLD.locale,OLD.expires_at,OLD.created_at)
 OR (NEW.party_id<>OLD.party_id AND current_setting('clinks.merging_party',true) IS DISTINCT FROM 'on')
 OR ((OLD.signed_at IS NOT NULL OR OLD.revoked_at IS NOT NULL) AND
 (NEW.signed_at,NEW.revoked_at,NEW.pdf,NEW.sha256) IS DISTINCT FROM (OLD.signed_at,OLD.revoked_at,OLD.pdf,OLD.sha256)) THEN
 RAISE EXCEPTION 'immutable clinical contract' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER keep_physio_contract BEFORE UPDATE ON physio_contracts FOR EACH ROW EXECUTE FUNCTION keep_physio_contract_snapshot();
REVOKE DELETE ON physio_contracts FROM clinks_app;
ALTER TABLE auth.one_time_tokens DROP CONSTRAINT one_time_tokens_purpose_check;
ALTER TABLE auth.one_time_tokens ADD CONSTRAINT one_time_tokens_purpose_check CHECK
 (purpose IN ('verify_email','reset_password','invitation','two_factor','invoice_link','newsletter_optin','document_share','physio_signature'));
ALTER TABLE auth.one_time_tokens ADD COLUMN physio_contract_id uuid REFERENCES physio_contracts ON DELETE CASCADE;
