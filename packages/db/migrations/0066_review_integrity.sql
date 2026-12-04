-- API-only staffing data must stay outside the replication role, including its default grants.
REVOKE SELECT ON spitex_visit_reserves, spitex_reserve_candidates FROM clinks_sync;

-- Read policies stay independent. Inserts check the new role, updates both sides of a
-- role change, and deletes the old role. Tenant system work is still tenant-scoped.
CREATE FUNCTION party_can_write(area_role text, action text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 SELECT current_user_id() IS NULL OR EXISTS (
   SELECT FROM memberships m JOIN roles r ON (r.tenant_id,r.id)=(m.tenant_id,m.role_id)
   JOIN tenants t ON t.id=m.tenant_id
   WHERE m.tenant_id=current_tenant_id() AND m.user_id=current_user_id() AND m.status='active'
   AND (area_role IS NULL OR area_role IN ('referrer','employee')
        OR split_part(party_role_permission(area_role),'.',1)=ANY(t.enabled_modules))
   AND (r.kind='administrator' OR (
     coalesce(party_role_permission(area_role),'contacts.read')=ANY(r.permissions)
     AND (action IS NULL OR action=ANY(r.permissions))
     AND (action IS NOT DISTINCT FROM 'contacts.labels.manage' OR CASE area_role
       WHEN 'employee' THEN 'team.manage' WHEN 'client' THEN 'spitex.write'
       WHEN 'patient' THEN 'physio.write' WHEN 'payer' THEN 'finance.write'
       WHEN 'supplier' THEN 'finance.write' ELSE 'contacts.write' END=ANY(r.permissions))
   ))
 )
$$;
DO $$
DECLARE rule record; gate text;
BEGIN
 FOR rule IN SELECT * FROM (VALUES
   ('contact_label_groups','role','contacts.labels.manage'),('contact_labels','role','contacts.labels.manage'),
   ('party_roles','role','contacts.read'),('party_links','role','contacts.write'),
   ('client_facets',quote_literal('client'),NULL),('patient_facets',quote_literal('patient'),NULL),
   ('employee_facets',quote_literal('employee'),NULL),('referrer_facets',quote_literal('referrer'),NULL),
   ('finance_facets',quote_literal('payer'),NULL)
 ) AS r(tbl,role_expr,action) LOOP
   gate := format('tenant_id=current_tenant_id() AND party_can_write(%s,%L)',rule.role_expr,rule.action);
   EXECUTE format('CREATE POLICY party_insert ON %I AS RESTRICTIVE FOR INSERT WITH CHECK (%s)',rule.tbl,gate);
   EXECUTE format('CREATE POLICY party_update ON %I AS RESTRICTIVE FOR UPDATE USING (%s) WITH CHECK (%s)',rule.tbl,gate,gate);
   EXECUTE format('CREATE POLICY party_delete ON %I AS RESTRICTIVE FOR DELETE USING (%s)',rule.tbl,gate);
 END LOOP;
END $$;

ALTER TABLE auth.media_orders ADD COLUMN offer_id uuid, ADD COLUMN legacy_purchase_slot bigint;
UPDATE auth.media_orders o SET offer_id=v.offer_id FROM media_offer_versions v WHERE v.id=o.offer_version_id;
ALTER TABLE auth.media_orders ALTER COLUMN offer_id SET NOT NULL,
 ADD FOREIGN KEY (tenant_id,scope,offer_id,offer_version_id) REFERENCES media_offer_versions(tenant_id,scope,offer_id,id);
-- Preserve contracts and payments already accepted across two versions. Each such
-- legacy order owns one disjoint point until it closes. Every new purchase covers
-- the whole range, so it conflicts with any remaining open contract for this offer.
WITH historical AS (
 SELECT id, row_number() OVER w AS slot, count(*) OVER w AS total
 FROM auth.media_orders WHERE status IN ('pending','active','past_due','ending')
 WINDOW w AS (PARTITION BY tenant_id,scope,viewer_id,offer_id ORDER BY id ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING)
)
UPDATE auth.media_orders o SET legacy_purchase_slot=h.slot FROM historical h WHERE h.total>1 AND h.id=o.id;
CREATE FUNCTION auth.bind_order_offer() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF NEW.offer_id IS NULL THEN SELECT v.offer_id INTO NEW.offer_id FROM public.media_offer_versions v WHERE v.id=NEW.offer_version_id; END IF;
 IF TG_OP='INSERT' OR NEW.status NOT IN ('pending','active','past_due','ending') THEN NEW.legacy_purchase_slot:=NULL; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER bind_order_offer BEFORE INSERT OR UPDATE OF status ON auth.media_orders FOR EACH ROW EXECUTE FUNCTION auth.bind_order_offer();
DROP INDEX auth.media_order_one_open_purchase;
ALTER TABLE auth.media_orders ADD CONSTRAINT media_order_one_open_purchase EXCLUDE USING gist
 (tenant_id WITH =, scope WITH =, viewer_id WITH =, offer_id WITH =, int8range(legacy_purchase_slot,legacy_purchase_slot,'[]') WITH &&)
 WHERE (status IN ('pending','active','past_due','ending'));

-- Payment history must remain reconcilable after a downgrade. Catalog and playback entry
-- points independently enforce the active product. Only immutable offer details need reading.
CREATE POLICY settlement_read ON media_offer_versions FOR SELECT USING (tenant_id=current_tenant_id() AND current_user_id() IS NULL);
CREATE POLICY settlement_read ON media_offer_items FOR SELECT USING (tenant_id=current_tenant_id() AND current_user_id() IS NULL);
CREATE POLICY settlement_grants ON auth.media_grants USING (tenant_id=current_tenant_id() AND current_user_id() IS NULL AND source='paid');
CREATE POLICY settlement_operations ON auth.media_grant_operations USING (tenant_id=current_tenant_id() AND current_user_id() IS NULL AND actor_id IS NULL);
CREATE POLICY system_sources_read ON auth.media_sources FOR SELECT USING (tenant_id=current_tenant_id() AND current_user_id() IS NULL);

CREATE OR REPLACE FUNCTION auth.wake_media_order_checks(account_ref text,event_id text,object_ref text) RETURNS void
 LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH matched AS MATERIALIZED (
  SELECT o.id FROM auth.media_orders o WHERE o.payment_account=account_ref AND
  (o.session_ref=object_ref OR o.subscription_ref=object_ref OR o.id::text=object_ref OR EXISTS
   (SELECT FROM auth.media_settlements s WHERE s.order_id=o.id AND (s.payment_ref=object_ref OR s.charge_ref=object_ref)))
 ), fresh AS (INSERT INTO auth.media_payment_events(payment_account,event_ref)
 SELECT account_ref,event_id WHERE EXISTS(SELECT FROM matched) ON CONFLICT DO NOTHING RETURNING 1)
 -- The signed event is immediately due, including when the worker clock lags the DB.
 UPDATE auth.media_orders o SET next_check_at='-infinity'::timestamptz,revision=revision+1,full_check=true FROM matched
 WHERE o.id=matched.id AND EXISTS(SELECT FROM fresh)
$$;

-- A successful encode keeps its renditions. Reap the large original durably even if
-- storage or the worker was unavailable just after the publication committed.
CREATE OR REPLACE FUNCTION media_upload_cleanup_due(job auth.media_uploads, checked_at timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 SELECT NOT job.original_removed AND (job.status IN ('ready','expired') OR
  (job.expires_at<=checked_at AND (job.status IN ('uploading','failed') OR
    (NOT public.media_can(job.scope,'edit') AND (job.status='queued' OR (job.status='processing' AND job.lease_until<=checked_at))))))
$$;
ALTER POLICY media_upload_cleanup_read ON auth.media_uploads USING (
 tenant_id=current_tenant_id() AND current_user_id() IS NULL AND (status IN ('ready','expired') OR media_upload_cleanup_due(media_uploads,now()))
);
ALTER POLICY media_upload_cleanup_write ON auth.media_uploads WITH CHECK (
 tenant_id=current_tenant_id() AND current_user_id() IS NULL AND status IN ('ready','expired') AND original_removed
);
CREATE OR REPLACE FUNCTION media_upload_due_scopes() RETURNS TABLE(workspace uuid, area text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT DISTINCT tenant_id,scope FROM auth.media_uploads
 WHERE status='queued' OR status='processing' AND lease_until<=now()
 OR status IN ('uploading','failed') AND expires_at<=now() OR status IN ('ready','expired') AND NOT original_removed
$$;
CREATE INDEX media_upload_ready_cleanup ON auth.media_uploads(tenant_id,scope) WHERE status='ready' AND NOT original_removed;
