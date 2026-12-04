-- Repair attachments created by the contract signer after the contact-to-party migration.
UPDATE documents d SET targets = (
 SELECT jsonb_agg(CASE WHEN target->>'kind' = 'contact' AND target->>'id' = c.party_id::text
   THEN target || '{"kind":"party"}'::jsonb ELSE target END ORDER BY position)
 FROM jsonb_array_elements(d.targets) WITH ORDINALITY AS t(target, position)
), revision = d.revision + 1, updated_at = now()
FROM contracts c
WHERE (c.tenant_id, c.linked_document_id) = (d.tenant_id, d.id)
AND d.targets @> jsonb_build_array(jsonb_build_object('kind', 'contact', 'id', c.party_id));
