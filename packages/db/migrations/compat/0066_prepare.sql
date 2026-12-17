-- Only for databases carrying 0066_audit_hardening.sql. Run inside the
-- transaction of 0066_review_integrity.sql, before its unmodified statements.
-- Fail closed if the owner cannot see every order or the snapshot differs.
SET LOCAL row_security = off;
LOCK TABLE auth.media_orders IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
 IF NOT EXISTS (
   SELECT FROM pg_attribute WHERE attrelid='auth.media_orders'::regclass AND attname='offer_id'
   AND atttypid='uuid'::regtype AND attnotnull AND NOT attisdropped
 ) OR EXISTS (
   SELECT FROM pg_attribute WHERE attrelid='auth.media_orders'::regclass
   AND attname IN ('legacy_purchase_slot','audit_offer_id') AND NOT attisdropped
 ) THEN
   RAISE EXCEPTION '0066: unexpected legacy media_orders layout';
 END IF;
END $$;
-- Keep the original association on every row until the new FK and equality
-- check have both succeeded. The old unique index follows this rename.
ALTER TABLE auth.media_orders RENAME COLUMN offer_id TO audit_offer_id;
-- Free PostgreSQL 18's generated constraint name for the canonical column.
ALTER TABLE auth.media_orders ALTER COLUMN audit_offer_id DROP NOT NULL;

-- Restore the policy inputs expected by review_integrity. In particular,
-- broad system policies must not override its narrower settlement policies.
DO $$
DECLARE tbl text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['contact_label_groups','contact_labels','party_roles','party_links',
   'client_facets','patient_facets','employee_facets','referrer_facets','finance_facets'] LOOP
   EXECUTE format('ALTER POLICY tenant_scope ON public.%I WITH CHECK (tenant_id=current_tenant_id())',tbl);
 END LOOP;
 FOREACH tbl IN ARRAY ARRAY['media_offers','media_offer_versions','media_offer_items'] LOOP
   EXECUTE format('DROP POLICY scope_seller ON public.%I',tbl);
   EXECUTE format('CREATE POLICY scope_seller ON public.%I USING (tenant_id=current_tenant_id() AND media_can(scope,''sell''))',tbl);
 END LOOP;
END $$;
ALTER POLICY media_internal ON auth.media_sources USING (
 tenant_id=current_tenant_id() AND current_user_id() IS NULL AND media_can(scope,'edit'));
ALTER POLICY scoped_media_system ON auth.media_grants USING (
 tenant_id=current_tenant_id() AND current_user_id() IS NULL AND media_can(scope,'assign'));
ALTER POLICY scoped_media_system ON auth.media_grant_operations USING (
 tenant_id=current_tenant_id() AND current_user_id() IS NULL AND media_can(scope,'assign'));
ALTER POLICY media_upload_cleanup_write ON auth.media_uploads USING (
 tenant_id=current_tenant_id() AND current_user_id() IS NULL AND media_upload_cleanup_due(media_uploads,now()));

-- The old worker also pruned payment events. Restore the non-deleting
-- version from 0063 before starting the current payment worker.
CREATE OR REPLACE FUNCTION auth.claim_media_order_checks(at_time timestamptz) RETURNS TABLE(id uuid,tenant_id uuid,scope text)
 LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH due AS (SELECT o.id FROM auth.media_orders o WHERE o.next_check_at<=at_time
 ORDER BY o.next_check_at,o.id LIMIT 20 FOR UPDATE SKIP LOCKED)
 UPDATE auth.media_orders o SET next_check_at=at_time+interval '2 minutes' FROM due WHERE o.id=due.id RETURNING o.id,o.tenant_id,o.scope
$$;
DROP INDEX IF EXISTS auth.media_orders_payment_subscription;
DROP INDEX IF EXISTS auth.media_settlements_charge;
