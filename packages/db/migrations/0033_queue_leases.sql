-- Lease-based claiming for worker queues so a crash or error after claiming never drops queued work.
ALTER TABLE auth.campaign_queue ADD COLUMN locked_until timestamptz;
ALTER TABLE auth.appointment_reminders ADD COLUMN locked_until timestamptz;
ALTER TABLE auth.document_text_queue ADD COLUMN locked_until timestamptz;

CREATE OR REPLACE FUNCTION auth.queue_document_text() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'INSERT' OR NEW.data_url IS DISTINCT FROM OLD.data_url THEN
		INSERT INTO auth.document_text_queue (document_id, tenant_id, locked_until)
		VALUES (NEW.id, NEW.tenant_id, NULL)
		ON CONFLICT (document_id) DO UPDATE SET locked_until = NULL, queued_at = now();
	END IF;
	RETURN NEW;
END
$$;
