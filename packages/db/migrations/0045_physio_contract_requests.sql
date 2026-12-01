-- The receipt and resource commit together. A late create cannot resurrect a deleted template.
CREATE TABLE auth.physio_contract_requests (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  operation text NOT NULL CHECK (operation IN ('template', 'issue')),
  request_id uuid NOT NULL,
  payload_hash bytea NOT NULL CHECK (octet_length(payload_hash) = 32),
  revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, user_id, operation, request_id)
);
ALTER TABLE auth.physio_contract_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth.physio_contract_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY request_owner ON auth.physio_contract_requests
  USING (tenant_id = current_tenant_id() AND user_id = current_user_id())
  WITH CHECK (tenant_id = current_tenant_id() AND user_id = current_user_id());
REVOKE UPDATE, DELETE ON auth.physio_contract_requests FROM clinks_app;
