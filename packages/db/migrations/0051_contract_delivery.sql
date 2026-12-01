-- A signer token or verification code must never appear in a synchronised outbox row.
CREATE TABLE auth.contract_mail (
 outbox_id uuid PRIMARY KEY,tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
 FOREIGN KEY(tenant_id,outbox_id) REFERENCES mail_outbox(tenant_id,id) ON DELETE CASCADE,
 encrypted_content text NOT NULL,attachment_contract_id uuid,
 FOREIGN KEY(tenant_id,attachment_contract_id) REFERENCES contracts(tenant_id,id) ON DELETE CASCADE
);
ALTER TABLE auth.contract_mail ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth.contract_mail FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_contract_delivery ON auth.contract_mail USING(tenant_id=current_tenant_id() AND current_user_id() IS NULL);
ALTER TABLE contracts ADD COLUMN practice_logo_data_url text, ADD COLUMN link_document_requested boolean NOT NULL DEFAULT false;
ALTER TABLE contract_templates ADD COLUMN starter_key text;
CREATE UNIQUE INDEX contract_starter ON contract_templates(tenant_id,starter_key,locale) WHERE starter_key IS NOT NULL;
ALTER TABLE auth.contract_requests DROP CONSTRAINT physio_contract_requests_operation_check;
ALTER TABLE auth.contract_requests ADD CHECK(operation IN ('template','issue','version'));
ALTER TABLE contract_template_versions ADD COLUMN base_pdf_object_version text;
ALTER TABLE contracts ADD COLUMN base_pdf_object_version text, ADD COLUMN sealed_pdf_object_version text;
CREATE FUNCTION keep_contract_storage_binding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.base_pdf_object_version,NEW.link_document_requested,NEW.practice_logo_data_url) IS DISTINCT FROM (OLD.base_pdf_object_version,OLD.link_document_requested,OLD.practice_logo_data_url)
 OR (OLD.status IN ('signed','declined','revoked','expired') AND NEW.sealed_pdf_object_version IS DISTINCT FROM OLD.sealed_pdf_object_version)
 THEN RAISE EXCEPTION 'immutable contract storage reference' USING ERRCODE='23514'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER contract_storage_binding BEFORE UPDATE ON contracts FOR EACH ROW EXECUTE FUNCTION keep_contract_storage_binding();
CREATE POLICY enqueue_contract_delivery ON auth.contract_mail FOR INSERT WITH CHECK(tenant_id=current_tenant_id());
