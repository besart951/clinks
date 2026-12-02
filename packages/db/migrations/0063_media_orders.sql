-- Independent of workspace seats, invoices, contacts and clinical billing.
CREATE TABLE auth.media_orders (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL,scope text NOT NULL,viewer_id uuid NOT NULL,offer_version_id uuid NOT NULL,
 seller text NOT NULL, payment_account text NOT NULL, session_ref text,checkout_url text,subscription_ref text,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','past_due','ending','ended','refunded','expired')),
 full_check boolean NOT NULL DEFAULT true, next_check_at timestamptz NOT NULL DEFAULT now(),revision int NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,scope,id),UNIQUE(payment_account,session_ref),
 FOREIGN KEY(tenant_id,scope,viewer_id) REFERENCES auth.media_viewers(tenant_id,scope,id),
 FOREIGN KEY(tenant_id,scope,offer_version_id) REFERENCES media_offer_versions(tenant_id,scope,id)
);
CREATE UNIQUE INDEX media_order_one_open_purchase ON auth.media_orders(tenant_id,scope,viewer_id,offer_version_id) WHERE status IN ('pending','active','past_due','ending');
CREATE INDEX media_order_owner ON auth.media_orders(tenant_id,scope,viewer_id,created_at);
CREATE INDEX media_order_due ON auth.media_orders(next_check_at,id);
-- Retry keys are opaque, including UUIDv4 browser keys. Persistent order identities are separate UUIDv7s.
CREATE TABLE auth.media_checkout_requests(
 id uuid PRIMARY KEY DEFAULT uuidv7(),tenant_id uuid NOT NULL,scope text NOT NULL,request_id uuid NOT NULL UNIQUE,order_id uuid NOT NULL,
 FOREIGN KEY(tenant_id,scope,order_id) REFERENCES auth.media_orders(tenant_id,scope,id)
);
CREATE TABLE auth.media_settlements(
 id uuid PRIMARY KEY DEFAULT uuidv7(), tenant_id uuid NOT NULL, scope text NOT NULL, order_id uuid NOT NULL,
 payment_ref text NOT NULL, charge_ref text NOT NULL, starts_at timestamptz NOT NULL,ends_at timestamptz NOT NULL,refunded boolean NOT NULL, receipt_url text,
 CHECK(ends_at>starts_at), UNIQUE(order_id,payment_ref),
 FOREIGN KEY(tenant_id,scope,order_id) REFERENCES auth.media_orders(tenant_id,scope,id)
);
CREATE TABLE auth.media_payment_events(
 payment_account text NOT NULL,event_ref text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(payment_account,event_ref)
);
DO $$
DECLARE tbl regclass;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['auth.media_orders'::regclass,'auth.media_checkout_requests'::regclass,'auth.media_settlements'::regclass] LOOP
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY',tbl);
  EXECUTE format('REVOKE ALL ON %s FROM clinks_app,clinks_sync',tbl);
  EXECUTE format('GRANT SELECT,INSERT ON %s TO clinks_app',tbl);
  EXECUTE format('CREATE POLICY media_payment_system ON %s USING (tenant_id=public.current_tenant_id() AND public.current_user_id() IS NULL)',tbl);
 END LOOP;
END $$;
GRANT UPDATE(full_check,session_ref,checkout_url,subscription_ref,status,next_check_at,revision,updated_at) ON auth.media_orders TO clinks_app;
GRANT UPDATE(refunded,receipt_url) ON auth.media_settlements TO clinks_app;
-- Event IDs are global per connected merchant. Only the owner of the signed-event routine
-- may deduplicate deliveries; workspace sessions and the sync login have no table access.
ALTER TABLE auth.media_payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth.media_payment_events FORCE ROW LEVEL SECURITY;
CREATE POLICY media_event_receiver ON auth.media_payment_events FOR INSERT TO CURRENT_USER WITH CHECK (true);
REVOKE ALL ON auth.media_payment_events FROM PUBLIC,clinks_app,clinks_sync;
-- The worker only receives identifiers. All order details remain inside tenant-scoped transactions.
CREATE FUNCTION auth.claim_media_order_checks(at_time timestamptz) RETURNS TABLE(id uuid,tenant_id uuid,scope text)
 LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH due AS (SELECT o.id FROM auth.media_orders o WHERE o.next_check_at<=at_time
 ORDER BY o.next_check_at,o.id LIMIT 20 FOR UPDATE SKIP LOCKED)
 UPDATE auth.media_orders o SET next_check_at=at_time+interval '2 minutes' FROM due WHERE o.id=due.id RETURNING o.id,o.tenant_id,o.scope
$$;
CREATE FUNCTION auth.wake_media_order_checks(account_ref text,event_id text,object_ref text) RETURNS void
 LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH fresh AS (INSERT INTO auth.media_payment_events(payment_account,event_ref)
 SELECT account_ref,event_id WHERE EXISTS(SELECT FROM auth.media_orders WHERE payment_account=account_ref)
 ON CONFLICT DO NOTHING RETURNING 1)
 UPDATE auth.media_orders o SET next_check_at=now(), revision=revision+1, full_check=true
 WHERE o.payment_account=account_ref AND (o.session_ref=object_ref OR o.subscription_ref=object_ref OR o.id::text=object_ref OR EXISTS
 (SELECT FROM auth.media_settlements s WHERE s.order_id=o.id AND (s.payment_ref=object_ref OR s.charge_ref=object_ref))) AND EXISTS(SELECT FROM fresh)
$$;
REVOKE ALL ON FUNCTION auth.claim_media_order_checks(timestamptz),auth.wake_media_order_checks(text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth.claim_media_order_checks(timestamptz),auth.wake_media_order_checks(text,text,text) TO clinks_app;
