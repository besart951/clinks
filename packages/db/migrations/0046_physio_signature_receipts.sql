-- Keep an exact-retry fingerprint only for the lifetime of the signing token.
ALTER TABLE auth.one_time_tokens ADD COLUMN physio_signature_hash bytea
  CHECK (physio_signature_hash IS NULL OR (
    purpose = 'physio_signature' AND physio_contract_id IS NOT NULL AND used_at IS NOT NULL
    AND octet_length(physio_signature_hash) = 32
  ));
