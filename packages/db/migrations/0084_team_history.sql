-- Ties are common on import. Match the keyset sort and conversation predicates.
CREATE INDEX team_history_cursor ON team_messages (tenant_id, created_at DESC, id DESC);
CREATE INDEX team_conversation ON team_messages (tenant_id, appointment_id, recipient_id, created_at DESC, id DESC);
CREATE INDEX team_direct ON team_messages (tenant_id, author_id, recipient_id, created_at DESC, id DESC)
 WHERE appointment_id IS NULL AND recipient_id IS NOT NULL;
