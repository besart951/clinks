-- Original records remain available to existing links and patient sheets throughout the rollout.
-- Acquiring write locks before copying also serializes signatures against this migration.
LOCK TABLE physio_contract_templates, physio_contracts, auth.physio_contract_requests, auth.one_time_tokens
 IN ACCESS EXCLUSIVE MODE;
ALTER TABLE physio_contract_templates NO FORCE ROW LEVEL SECURITY;
ALTER TABLE physio_contracts NO FORCE ROW LEVEL SECURITY;

CREATE TABLE contract_templates (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE, UNIQUE(tenant_id,id),
 scope text NOT NULL CHECK(scope IN ('general','physio','spitex','hr','finance')),
 kind text NOT NULL CHECK(kind IN ('editor','pdf_overlay')),
 title text NOT NULL, description text NOT NULL DEFAULT '',
 locale text NOT NULL DEFAULT 'de-CH' CHECK(locale IN ('de-CH','en-US')),
 signing_order text NOT NULL DEFAULT 'parallel' CHECK(signing_order IN ('parallel','sequential')),
 require_otp boolean NOT NULL DEFAULT false, default_expiry_hours smallint NOT NULL DEFAULT 168 CHECK(default_expiry_hours BETWEEN 1 AND 720),
 allow_recipient_decline boolean NOT NULL DEFAULT true, current_version_id uuid, archived boolean NOT NULL DEFAULT false,
 revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE contract_template_versions (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE, template_id uuid NOT NULL,
 UNIQUE(tenant_id,id), UNIQUE(tenant_id,template_id,id),
 FOREIGN KEY(tenant_id,template_id) REFERENCES contract_templates(tenant_id,id) ON DELETE CASCADE,
 version_number integer NOT NULL CHECK(version_number>=1), UNIQUE(tenant_id,template_id,version_number),
 document_json jsonb, base_pdf_object_key text, base_pdf_storage_id uuid,
 base_pdf_sha256 text CHECK(base_pdf_sha256 ~ '^[0-9a-f]{64}$'), base_pdf_page_count smallint CHECK(base_pdf_page_count BETWEEN 1 AND 50),
 base_pdf_size integer CHECK(base_pdf_size BETWEEN 1 AND 15728640),
 CHECK((document_json IS NOT NULL AND base_pdf_object_key IS NULL) OR
       (document_json IS NULL AND base_pdf_object_key IS NOT NULL AND base_pdf_sha256 IS NOT NULL AND base_pdf_page_count IS NOT NULL AND base_pdf_size IS NOT NULL)),
 signer_roles jsonb NOT NULL CHECK(jsonb_typeof(signer_roles)='array'), fields jsonb NOT NULL CHECK(jsonb_typeof(fields)='array'),
 created_by uuid REFERENCES users ON DELETE SET NULL, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE contract_templates ADD FOREIGN KEY(tenant_id,id,current_version_id)
 REFERENCES contract_template_versions(tenant_id,template_id,id) DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE contracts (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE, UNIQUE(tenant_id,id),
 scope text NOT NULL CHECK(scope IN ('general','physio','spitex','hr','finance')),
 kind text NOT NULL CHECK(kind IN ('editor','pdf_overlay')), template_id uuid, template_version_id uuid,
 FOREIGN KEY(tenant_id,template_id) REFERENCES contract_templates(tenant_id,id) ON DELETE SET NULL (template_id),
 FOREIGN KEY(tenant_id,template_version_id) REFERENCES contract_template_versions(tenant_id,id) ON DELETE SET NULL (template_version_id),
 FOREIGN KEY(tenant_id,template_id,template_version_id) REFERENCES contract_template_versions(tenant_id,template_id,id),
 party_id uuid NOT NULL, FOREIGN KEY(tenant_id,party_id) REFERENCES parties(tenant_id,id),
 title text NOT NULL, locale text NOT NULL CHECK(locale IN ('de-CH','en-US')),
 signing_order text NOT NULL DEFAULT 'parallel' CHECK(signing_order IN ('parallel','sequential')),
 require_otp boolean NOT NULL DEFAULT false, allow_recipient_decline boolean NOT NULL DEFAULT true,
 signing_provider text NOT NULL DEFAULT 'ees_internal' CHECK(signing_provider IN ('ees_internal','qes_external')), provider_external_id text,
 snapshot_json jsonb, base_pdf_object_key text, base_pdf_storage_id uuid, base_pdf_sha256 text CHECK(base_pdf_sha256 ~ '^[0-9a-f]{64}$'),
 fields_snapshot jsonb NOT NULL CHECK(jsonb_typeof(fields_snapshot)='array'),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','partially_signed','signed','declined','revoked','expired')),
 expires_at timestamptz NOT NULL, completed_at timestamptz, revoked_at timestamptz, declined_at timestamptz, decline_reason text,
 sealed_pdf_object_key text, sealed_pdf_storage_id uuid, sealed_pdf_sha256 text CHECK(sealed_pdf_sha256 ~ '^[0-9a-f]{64}$'),
 -- Preserves historical PDFs byte-for-byte without relying on external I/O in an SQL migration.
 archived_pdf_bytes bytea, CHECK(archived_pdf_bytes IS NULL OR
  (sealed_pdf_object_key='db:' || id::text AND sealed_pdf_sha256=encode(sha256(archived_pdf_bytes),'hex'))),
 CHECK (status<>'signed' OR (completed_at IS NOT NULL AND revoked_at IS NULL AND declined_at IS NULL AND sealed_pdf_object_key IS NOT NULL AND sealed_pdf_sha256 IS NOT NULL)),
 linked_document_id uuid, FOREIGN KEY(tenant_id,linked_document_id) REFERENCES documents(tenant_id,id) ON DELETE SET NULL (linked_document_id),
 CHECK(linked_document_id IS NULL OR scope IN ('general','finance','hr')),
 created_by uuid REFERENCES users ON DELETE SET NULL, revision integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contracts_patient ON contracts(tenant_id,party_id,created_at DESC);
CREATE TABLE contract_signers (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE, UNIQUE(tenant_id,id),
 contract_id uuid NOT NULL, FOREIGN KEY(tenant_id,contract_id) REFERENCES contracts(tenant_id,id) ON DELETE CASCADE,
 UNIQUE(tenant_id,contract_id,id), role_key text NOT NULL, role_label text NOT NULL, UNIQUE(tenant_id,contract_id,role_key),
 kind text NOT NULL CHECK(kind IN ('external','practice')), signing_order smallint NOT NULL DEFAULT 1 CHECK(signing_order>=1), required boolean NOT NULL DEFAULT true,
 party_id uuid, FOREIGN KEY(tenant_id,party_id) REFERENCES parties(tenant_id,id),
 user_id uuid, FOREIGN KEY(tenant_id,user_id) REFERENCES memberships(tenant_id,user_id),
 signer_name text NOT NULL, signer_email text,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('waiting','pending','signed','declined','revoked')),
 otp_verified_at timestamptz, signed_at timestamptz, declined_at timestamptz, decline_reason text, place text, field_values jsonb,
 ip_hash text,user_agent_hash text,reminded_at timestamptz,
 delivery text NOT NULL DEFAULT 'link' CHECK(delivery IN ('link','email','kiosk')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE contract_audit_events (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE, UNIQUE(tenant_id,id),
 contract_id uuid NOT NULL, FOREIGN KEY(tenant_id,contract_id) REFERENCES contracts(tenant_id,id) ON DELETE CASCADE,
 signer_id uuid, FOREIGN KEY(tenant_id,contract_id,signer_id) REFERENCES contract_signers(tenant_id,contract_id,id),
 event_type text NOT NULL CHECK(event_type IN ('issued','sent','viewed','otp_verified','signed','declined','revoked','reminded','sealed')),
 actor_user_id uuid REFERENCES users ON DELETE SET NULL, ip_hash text, meta jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contract_audit_timeline ON contract_audit_events(tenant_id,contract_id,created_at);
CREATE TABLE auth.user_saved_signatures (
 tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,user_id uuid NOT NULL, signature jsonb NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(tenant_id,user_id),
 FOREIGN KEY(tenant_id,user_id) REFERENCES memberships(tenant_id,user_id) ON DELETE CASCADE
);
CREATE TABLE auth.contract_otp_challenges (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE, contract_signer_id uuid NOT NULL,
 FOREIGN KEY(tenant_id,contract_signer_id) REFERENCES contract_signers(tenant_id,id) ON DELETE CASCADE,
 UNIQUE(tenant_id,contract_signer_id), otp_hash bytea NOT NULL CHECK(octet_length(otp_hash)=32),
 attempts smallint NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),resend_count smallint NOT NULL DEFAULT 0,
 last_sent_at timestamptz NOT NULL, expires_at timestamptz NOT NULL,verified_at timestamptz,created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE auth.physio_contract_requests RENAME TO contract_requests;

CREATE FUNCTION pg_temp.contract_text_doc(body text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
 SELECT jsonb_build_object('type','doc','content',COALESCE(jsonb_agg(
  CASE WHEN line='' THEN '{"type":"paragraph"}'::jsonb ELSE jsonb_build_object('type','paragraph','content',
    jsonb_build_array(jsonb_build_object('type','text','text',line))) END ORDER BY n),'[]'::jsonb))
 FROM unnest(string_to_array(replace(body,E'\r\n',E'\n'),E'\n')) WITH ORDINALITY AS lines(line,n)
$$;
CREATE FUNCTION pg_temp.patient_fields() RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
 SELECT '[{"id":"signature","type":"signature","roleKey":"patient","required":true,"label":"Unterschrift"},{"id":"place","type":"place","roleKey":"patient","required":true,"label":"Ort"}]'::jsonb
$$;
INSERT INTO contract_templates(id,tenant_id,scope,kind,title,revision,created_at,updated_at)
 SELECT id,tenant_id,'physio','editor',title,revision,created_at,updated_at FROM physio_contract_templates;
INSERT INTO contract_template_versions(id,tenant_id,template_id,version_number,document_json,signer_roles,fields,created_at)
 SELECT uuidv7(),tenant_id,id,1,pg_temp.contract_text_doc(body),
 '[{"key":"patient","label":"Patient:in","kind":"external","order":1,"required":true}]'::jsonb,
 pg_temp.patient_fields(),created_at FROM physio_contract_templates;
UPDATE contract_templates t SET current_version_id=v.id FROM contract_template_versions v WHERE v.template_id=t.id;
SET CONSTRAINTS ALL IMMEDIATE;
INSERT INTO contracts(id,tenant_id,party_id,scope,kind,title,locale,snapshot_json,fields_snapshot,status,expires_at,
 completed_at,revoked_at,sealed_pdf_object_key,sealed_pdf_sha256,archived_pdf_bytes,created_at,updated_at,revision)
 SELECT id,tenant_id,party_id,'physio','editor',title,locale,
 pg_temp.contract_text_doc(body)||jsonb_build_object('attrs',jsonb_build_object('patientName',patient_name,'practiceName',practice_name)),
 pg_temp.patient_fields(),CASE WHEN signed_at IS NOT NULL THEN 'signed' WHEN revoked_at IS NOT NULL THEN 'revoked'
 WHEN expires_at<=now() THEN 'expired' ELSE 'pending' END,expires_at,signed_at,revoked_at,
 CASE WHEN pdf IS NOT NULL THEN 'db:'||id::text END,sha256,pdf,created_at,updated_at,revision FROM physio_contracts;
INSERT INTO contract_signers(id,tenant_id,contract_id,party_id,role_key,role_label,kind,signer_name,status,signed_at,created_at,updated_at)
 SELECT id,tenant_id,id,party_id,'patient','Patient:in','external',patient_name,
 CASE WHEN signed_at IS NOT NULL THEN 'signed' WHEN revoked_at IS NOT NULL THEN 'revoked' ELSE 'pending' END,
 signed_at,created_at,updated_at FROM physio_contracts;
INSERT INTO contract_audit_events(id,tenant_id,contract_id,signer_id,event_type,created_at)
 SELECT uuidv7(),tenant_id,id,NULL,'issued',created_at FROM physio_contracts
 UNION ALL SELECT uuidv7(),tenant_id,id,id,'signed',signed_at FROM physio_contracts WHERE signed_at IS NOT NULL
 UNION ALL SELECT uuidv7(),tenant_id,id,NULL,'sealed',signed_at FROM physio_contracts WHERE signed_at IS NOT NULL
 UNION ALL SELECT uuidv7(),tenant_id,id,NULL,'revoked',revoked_at FROM physio_contracts WHERE revoked_at IS NOT NULL;

ALTER TABLE auth.one_time_tokens DROP CONSTRAINT one_time_tokens_purpose_check,
 DROP CONSTRAINT one_time_tokens_physio_contract_id_fkey,
 DROP CONSTRAINT one_time_tokens_check;
ALTER TABLE auth.one_time_tokens RENAME COLUMN physio_contract_id TO contract_signer_id;
ALTER TABLE auth.one_time_tokens RENAME COLUMN physio_signature_hash TO contract_signature_hash;
UPDATE auth.one_time_tokens SET purpose='contract_sign' WHERE purpose='physio_signature';
ALTER TABLE auth.one_time_tokens ADD CONSTRAINT one_time_tokens_purpose_check CHECK
 (purpose IN ('verify_email','reset_password','invitation','two_factor','invoice_link','newsletter_optin','document_share','contract_sign','booking_manage')),
 ADD FOREIGN KEY(tenant_id,contract_signer_id) REFERENCES contract_signers(tenant_id,id) ON DELETE CASCADE,
 ADD CHECK(purpose<>'contract_sign' OR (tenant_id IS NOT NULL AND contract_signer_id IS NOT NULL)),
 ADD CHECK(contract_signature_hash IS NULL OR (purpose='contract_sign' AND used_at IS NOT NULL AND octet_length(contract_signature_hash)=32));
DO $$ BEGIN IF to_regclass('booking_settings') IS NOT NULL THEN
 ALTER TABLE booking_settings DROP CONSTRAINT IF EXISTS booking_settings_default_template_fk;
 ALTER TABLE booking_settings ADD CONSTRAINT booking_settings_default_template_fk FOREIGN KEY(tenant_id,default_contract_template_id)
 REFERENCES contract_templates(tenant_id,id) ON DELETE SET NULL(default_contract_template_id);
END IF; END $$;
DROP TABLE physio_contracts, physio_contract_templates;
DROP FUNCTION keep_physio_contract_snapshot();

-- Only references to merged parties and explicit workflow transitions may change after issuance.
CREATE FUNCTION keep_contract_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.id,NEW.tenant_id,NEW.scope,NEW.kind,NEW.template_id,NEW.template_version_id,NEW.title,NEW.locale,
  NEW.signing_order,NEW.require_otp,NEW.allow_recipient_decline,NEW.signing_provider,NEW.snapshot_json,
  NEW.base_pdf_object_key,NEW.base_pdf_storage_id,NEW.base_pdf_sha256,NEW.fields_snapshot,NEW.expires_at,NEW.created_at)
 IS DISTINCT FROM (OLD.id,OLD.tenant_id,OLD.scope,OLD.kind,OLD.template_id,OLD.template_version_id,OLD.title,OLD.locale,
  OLD.signing_order,OLD.require_otp,OLD.allow_recipient_decline,OLD.signing_provider,OLD.snapshot_json,
  OLD.base_pdf_object_key,OLD.base_pdf_storage_id,OLD.base_pdf_sha256,OLD.fields_snapshot,OLD.expires_at,OLD.created_at)
 OR (NEW.party_id<>OLD.party_id AND current_setting('clinks.merging_party',true) IS DISTINCT FROM 'on')
 OR (OLD.status IN ('signed','declined','revoked','expired') AND
  (NEW.status,NEW.completed_at,NEW.revoked_at,NEW.declined_at,NEW.decline_reason,NEW.sealed_pdf_object_key,NEW.sealed_pdf_storage_id,NEW.sealed_pdf_sha256,NEW.archived_pdf_bytes)
  IS DISTINCT FROM (OLD.status,OLD.completed_at,OLD.revoked_at,OLD.declined_at,OLD.decline_reason,OLD.sealed_pdf_object_key,OLD.sealed_pdf_storage_id,OLD.sealed_pdf_sha256,OLD.archived_pdf_bytes))
 THEN RAISE EXCEPTION 'immutable contract' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER keep_contract BEFORE UPDATE ON contracts FOR EACH ROW EXECUTE FUNCTION keep_contract_snapshot();
CREATE FUNCTION keep_template_scope() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF (NEW.id,NEW.tenant_id,NEW.scope,NEW.kind) IS DISTINCT FROM (OLD.id,OLD.tenant_id,OLD.scope,OLD.kind)
 THEN RAISE EXCEPTION 'immutable template scope and kind' USING ERRCODE='23514'; END IF; RETURN NEW; END $$;
CREATE TRIGGER keep_template_boundary BEFORE UPDATE ON contract_templates FOR EACH ROW EXECUTE FUNCTION keep_template_scope();

CREATE FUNCTION contract_scope_readable(p_tenant_id uuid,p_scope text) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT p_tenant_id=current_tenant_id() AND (current_user_id() IS NULL OR CASE WHEN p_scope='hr' THEN EXISTS(
  SELECT FROM memberships m JOIN roles r ON (m.tenant_id,m.role_id)=(r.tenant_id,r.id)
  WHERE m.tenant_id=p_tenant_id AND m.user_id=current_user_id() AND m.status='active'
   AND (r.kind='administrator' OR 'team.manage'=ANY(r.permissions)))
 ELSE EXISTS(SELECT FROM sync_access WHERE tenant_id=p_tenant_id AND user_id=current_user_id() AND
 CASE p_scope WHEN 'general' THEN 'contacts.read' WHEN 'physio' THEN 'physio.read' WHEN 'spitex' THEN 'spitex.read'
 WHEN 'finance' THEN 'finance.read' END = ANY(read_permissions)) END)
$$;
DO $$ DECLARE tbl text;
BEGIN FOREACH tbl IN ARRAY ARRAY['contract_templates','contract_template_versions','contracts','contract_signers','contract_audit_events'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tbl);
 EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',tbl);
 EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON %I TO clinks_app',tbl);
 EXECUTE format('REVOKE ALL ON %I FROM clinks_sync',tbl);
END LOOP; END $$;
CREATE POLICY tenant_scope ON contract_templates USING (contract_scope_readable(tenant_id,scope));
CREATE POLICY tenant_scope ON contracts USING (contract_scope_readable(tenant_id,scope));
-- HR self-service remains available to an active employee whose role lacks contact directory access.
CREATE POLICY own_employee_profile ON employee_facets FOR SELECT USING (tenant_id=current_tenant_id() AND user_id=current_user_id()
 AND EXISTS(SELECT FROM memberships m WHERE m.tenant_id=employee_facets.tenant_id AND m.user_id=current_user_id() AND m.status='active'));
CREATE POLICY own_hr ON contracts FOR SELECT USING (tenant_id=current_tenant_id() AND scope='hr' AND EXISTS(SELECT FROM memberships m WHERE m.tenant_id=contracts.tenant_id AND m.user_id=current_user_id() AND m.status='active') AND EXISTS
 (SELECT FROM employee_facets e WHERE e.tenant_id=contracts.tenant_id AND e.party_id=contracts.party_id AND e.user_id=current_user_id()));
CREATE POLICY tenant_scope ON contract_template_versions USING (tenant_id=current_tenant_id() AND EXISTS
 (SELECT FROM contract_templates t WHERE t.id=template_id AND t.tenant_id=contract_template_versions.tenant_id));
CREATE POLICY tenant_scope ON contract_signers USING (tenant_id=current_tenant_id() AND EXISTS
 (SELECT FROM contracts c WHERE c.id=contract_id AND c.tenant_id=contract_signers.tenant_id));
CREATE POLICY tenant_scope ON contract_audit_events USING (tenant_id=current_tenant_id() AND EXISTS
 (SELECT FROM contracts c WHERE c.id=contract_id AND c.tenant_id=contract_audit_events.tenant_id));
ALTER TABLE auth.user_saved_signatures ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth.user_saved_signatures FORCE ROW LEVEL SECURITY;
CREATE POLICY signature_owner ON auth.user_saved_signatures USING(tenant_id=current_tenant_id() AND user_id=current_user_id());
ALTER TABLE auth.contract_otp_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth.contract_otp_challenges FORCE ROW LEVEL SECURITY;
CREATE POLICY system_access ON auth.contract_otp_challenges USING(tenant_id=current_tenant_id() AND current_user_id() IS NULL);
-- HR self-service is strictly read-only. Do not inherit child write access from a parent SELECT.
CREATE POLICY signer_write ON contract_signers AS RESTRICTIVE FOR UPDATE USING (EXISTS(SELECT FROM contracts c WHERE c.id=contract_id AND contract_scope_readable(c.tenant_id,c.scope)));
CREATE POLICY signer_insert ON contract_signers AS RESTRICTIVE FOR INSERT WITH CHECK(EXISTS(SELECT FROM contracts c WHERE c.id=contract_id AND contract_scope_readable(c.tenant_id,c.scope)));
CREATE POLICY audit_insert ON contract_audit_events AS RESTRICTIVE FOR INSERT WITH CHECK(EXISTS(SELECT FROM contracts c WHERE c.id=contract_id AND contract_scope_readable(c.tenant_id,c.scope)));
REVOKE UPDATE,DELETE ON contract_template_versions,contract_audit_events,auth.contract_requests FROM clinks_app;
REVOKE DELETE ON contracts,contract_signers FROM clinks_app;
