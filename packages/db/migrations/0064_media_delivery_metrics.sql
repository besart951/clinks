-- Preserve neutral subjects. Classify new audience mail for operational delivery counts.
ALTER TABLE mail_outbox ADD COLUMN media_scope text
 CHECK (media_scope IS NULL OR (kind = 'system' AND media_scope IN ('physio','spitex')));
CREATE INDEX media_outbox_delivery_window ON mail_outbox(created_at, tenant_id, media_scope)
 WHERE media_scope IS NOT NULL;

