-- Workspace ids and the next check only. A worker locks one row in the tenant's
-- transaction. No order or recipient information is accessible across workspaces.
CREATE TABLE auth.order_review_queue (
 tenant_id uuid PRIMARY KEY REFERENCES tenants ON DELETE CASCADE,
 check_after timestamptz NOT NULL DEFAULT '-infinity'
);
CREATE INDEX ON auth.order_review_queue(check_after);

-- Include existing orders even when the migration owner is subject to forced RLS.
-- The migration runs in a transaction, and the owner-only exception ends here.
ALTER TABLE care_orders NO FORCE ROW LEVEL SECURITY;
INSERT INTO auth.order_review_queue(tenant_id) SELECT DISTINCT tenant_id FROM care_orders;
ALTER TABLE care_orders FORCE ROW LEVEL SECURITY;

-- Changes wake the daily check. Rows written concurrently with the worker wait
-- for its queue lock, then make the next pass due again.
CREATE FUNCTION auth.wake_order_review() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE workspace uuid;
BEGIN
 IF TG_TABLE_NAME='care_orders' AND TG_OP='INSERT' THEN
  INSERT INTO auth.order_review_queue(tenant_id) VALUES (NEW.tenant_id)
   ON CONFLICT (tenant_id) DO UPDATE SET check_after='-infinity';
  RETURN NULL;
 END IF;
 IF TG_TABLE_NAME='tenants' THEN workspace:=NEW.id;
 ELSIF TG_OP='DELETE' THEN workspace:=OLD.tenant_id;
 ELSE workspace:=NEW.tenant_id;
 END IF;
 UPDATE auth.order_review_queue SET check_after='-infinity' WHERE tenant_id=workspace;
 RETURN NULL;
END $$;
CREATE TRIGGER order_review AFTER INSERT OR UPDATE OF party_id, valid_from, valid_until OR DELETE ON care_orders
 FOR EACH ROW EXECUTE FUNCTION auth.wake_order_review();
CREATE TRIGGER order_review AFTER INSERT OR UPDATE OF role, status, party_id OR DELETE ON party_roles
 FOR EACH ROW EXECUTE FUNCTION auth.wake_order_review();
CREATE TRIGGER order_review AFTER UPDATE OF archived ON parties
 FOR EACH ROW WHEN (OLD.archived IS DISTINCT FROM NEW.archived) EXECUTE FUNCTION auth.wake_order_review();
CREATE TRIGGER order_review AFTER INSERT OR UPDATE OF status, role_id, user_id, platform_access OR DELETE ON memberships
 FOR EACH ROW EXECUTE FUNCTION auth.wake_order_review();
CREATE TRIGGER order_review AFTER UPDATE OF kind, permissions ON roles
 FOR EACH ROW EXECUTE FUNCTION auth.wake_order_review();
CREATE TRIGGER order_review AFTER UPDATE OF plan, enabled_modules, time_zone ON tenants
 FOR EACH ROW EXECUTE FUNCTION auth.wake_order_review();

-- Keep the deduplication key even when its notification is retired. The order
-- may already have been removed by the time the next check retires the notice.
CREATE TABLE auth.order_notices (
 id uuid PRIMARY KEY,
 tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 order_id uuid NOT NULL,
 valid_until date NOT NULL,
 threshold integer NOT NULL CHECK(threshold >= 0),
 retired_at timestamptz,
 revision integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,user_id,order_id,valid_until,threshold)
);
CREATE INDEX ON auth.order_notices(tenant_id) WHERE retired_at IS NULL;
ALTER TABLE auth.order_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth.order_notices FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_notices ON auth.order_notices USING (
 tenant_id=current_tenant_id() AND (current_user_id() IS NULL OR user_id=current_user_id())
);
GRANT SELECT, INSERT, UPDATE, DELETE ON auth.order_review_queue, auth.order_notices TO clinks_app;

-- Internal reminders do not enqueue a device push. All other activity keeps its existing behaviour.
CREATE OR REPLACE TRIGGER push_activity AFTER INSERT ON notifications
 FOR EACH ROW WHEN ((NEW.message->>'key') IS DISTINCT FROM 'ui.ws.notification.order_expiring')
 EXECUTE FUNCTION auth.queue_activity();
