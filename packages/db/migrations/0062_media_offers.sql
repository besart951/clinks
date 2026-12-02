-- Merchant approval belongs to operators. A workspace can only select an approved local profile.
CREATE TABLE auth.media_merchants (
 id uuid PRIMARY KEY DEFAULT uuidv7(), tenant_id uuid NOT NULL, scope text NOT NULL,
 seller text NOT NULL CHECK(length(trim(seller)) BETWEEN 1 AND 240),
 approved boolean NOT NULL DEFAULT false, payment_account text, checkout_approved boolean NOT NULL DEFAULT false,
 CHECK(NOT checkout_approved OR (approved AND payment_account IS NOT NULL)),
 UNIQUE(tenant_id,scope,id), FOREIGN KEY(tenant_id,scope) REFERENCES media_libraries(tenant_id,scope)
);
CREATE TABLE media_offers (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL, scope text NOT NULL, paused boolean NOT NULL DEFAULT false,
 revision integer NOT NULL DEFAULT 1, current_version_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,scope,id), FOREIGN KEY(tenant_id,scope) REFERENCES media_libraries(tenant_id,scope)
);
CREATE TABLE media_offer_versions (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL, scope text NOT NULL, offer_id uuid NOT NULL, merchant_id uuid NOT NULL,
 title text NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 160), terms text NOT NULL CHECK(length(trim(terms)) BETWEEN 1 AND 5000),
 amount_rappen int NOT NULL CHECK(amount_rappen BETWEEN 50 AND 99999999),
 unit text NOT NULL CHECK(unit IN ('day','month','year')), units int NOT NULL CHECK(units>0 AND units<=CASE unit WHEN 'day' THEN 3660 WHEN 'month' THEN 36 ELSE 3 END),
 starts_at timestamptz, ends_at timestamptz, CHECK(ends_at>starts_at),
 revision int NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,scope,id), UNIQUE(tenant_id,scope,offer_id,id),
 FOREIGN KEY(tenant_id,scope,merchant_id) REFERENCES auth.media_merchants(tenant_id,scope,id),
 FOREIGN KEY(tenant_id,scope,offer_id) REFERENCES media_offers(tenant_id,scope,id)
);
ALTER TABLE media_offers ADD FOREIGN KEY(tenant_id,scope,id,current_version_id) REFERENCES media_offer_versions(tenant_id,scope,offer_id,id) DEFERRABLE INITIALLY DEFERRED;
CREATE TABLE media_offer_items (
 id uuid PRIMARY KEY DEFAULT uuidv7(), tenant_id uuid NOT NULL, scope text NOT NULL, offer_version_id uuid NOT NULL,
 media_version_id uuid, playlist_version_id uuid, title text NOT NULL,
 revision int NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(num_nonnulls(media_version_id,playlist_version_id)=1),
 UNIQUE NULLS NOT DISTINCT(tenant_id,scope,offer_version_id,media_version_id,playlist_version_id),
 FOREIGN KEY(tenant_id,scope,offer_version_id) REFERENCES media_offer_versions(tenant_id,scope,id),
 FOREIGN KEY(tenant_id,scope,media_version_id) REFERENCES media_version_publications(tenant_id,scope,id),
 FOREIGN KEY(tenant_id,scope,playlist_version_id) REFERENCES media_playlist_versions(tenant_id,scope,id)
);
DO $$
DECLARE tbl regclass;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['auth.media_merchants'::regclass,'media_offers'::regclass,'media_offer_versions'::regclass,'media_offer_items'::regclass] LOOP
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY',tbl);
  EXECUTE format('REVOKE ALL ON %s FROM clinks_app,clinks_sync',tbl);
  EXECUTE format('GRANT SELECT ON %s TO clinks_app',tbl);
  EXECUTE format('CREATE POLICY scope_seller ON %s USING (tenant_id=current_tenant_id() AND media_can(scope,''sell''))',tbl);
  IF tbl <> 'auth.media_merchants'::regclass THEN EXECUTE format('GRANT INSERT ON %s TO clinks_app',tbl); END IF;
 END LOOP;
END $$;
GRANT UPDATE(paused,revision,current_version_id,updated_at) ON media_offers TO clinks_app;
CREATE VIEW media_current_offer_targets WITH(security_invoker=true) AS
 SELECT i.tenant_id,i.scope,o.id AS offer_id,i.media_version_id,i.playlist_version_id
 FROM media_offer_items i JOIN media_offers o ON (i.tenant_id,i.scope,i.offer_version_id)=(o.tenant_id,o.scope,o.current_version_id);
GRANT SELECT ON media_current_offer_targets TO clinks_app;
-- Eligibility for a new sale includes every exercise in a program; the snapshots themselves stay immutable.
CREATE VIEW media_sale_targets WITH(security_invoker=true) AS
 SELECT p.tenant_id,p.scope,p.id,'video'::text AS kind,p.details->>'title' AS title,(a.current_version_id=p.id) AS current
 FROM media_version_publications p JOIN media_editorial_assets a ON (a.tenant_id,a.scope,a.id)=(p.tenant_id,p.scope,p.asset_id)
 WHERE p.package_eligible AND NOT a.blocked
 UNION ALL
 SELECT p.tenant_id,p.scope,p.id,'playlist',p.details->>'title',(a.current_version_id=p.id)
 FROM media_playlist_versions p JOIN media_playlists a ON (a.tenant_id,a.scope,a.id)=(p.tenant_id,p.scope,p.playlist_id)
 WHERE p.package_eligible AND NOT a.blocked AND EXISTS(SELECT FROM media_playlist_entries e WHERE e.playlist_version_id=p.id)
 AND NOT EXISTS(SELECT FROM media_playlist_entries e JOIN media_version_publications v ON v.id=e.media_version_id
  JOIN media_editorial_assets ea ON ea.id=v.asset_id WHERE e.playlist_version_id=p.id AND (ea.blocked OR NOT v.package_eligible));
GRANT SELECT ON media_sale_targets TO clinks_app;
