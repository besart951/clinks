-- Personal instructions never enter the public library, the mail body or PowerSync.
CREATE TABLE auth.media_plans(
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL, scope text NOT NULL,viewer_id uuid NOT NULL,
 instruction text NOT NULL CHECK(length(instruction)<=4000),starts_on date NOT NULL,through date NOT NULL CHECK(through>=starts_on),
 revoked boolean NOT NULL DEFAULT false,revision integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),
 position_index int CHECK(position_index>=0),position_seconds double precision CHECK(position_seconds BETWEEN 0 AND 86400),
 CHECK ((position_index IS NULL)=(position_seconds IS NULL)),
 UNIQUE(tenant_id,scope,id), FOREIGN KEY(tenant_id,scope,viewer_id) REFERENCES auth.media_viewers(tenant_id,scope,id) ON DELETE CASCADE
);
CREATE INDEX media_plans_recipient ON auth.media_plans(tenant_id,scope,viewer_id,starts_on);
CREATE TABLE auth.media_plan_items(
 id uuid PRIMARY KEY,tenant_id uuid NOT NULL,scope text NOT NULL,plan_id uuid NOT NULL,position int NOT NULL CHECK(position BETWEEN 0 AND 23),grant_id uuid NOT NULL UNIQUE,
 UNIQUE(plan_id,position),FOREIGN KEY(tenant_id,scope,plan_id) REFERENCES auth.media_plans(tenant_id,scope,id) ON DELETE CASCADE,
 FOREIGN KEY(tenant_id,scope,grant_id) REFERENCES auth.media_grants(tenant_id,scope,id)
);
CREATE TABLE auth.media_plan_operations(
 id uuid PRIMARY KEY,tenant_id uuid NOT NULL,scope text NOT NULL,plan_id uuid NOT NULL,actor_id uuid NOT NULL,
 digest bytea NOT NULL CHECK(octet_length(digest)=32), created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant_id,scope,plan_id) REFERENCES auth.media_plans(tenant_id,scope,id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED
);
DO $$ DECLARE tbl text; BEGIN
 FOREACH tbl IN ARRAY ARRAY['media_plans','media_plan_items','media_plan_operations'] LOOP
  EXECUTE format('ALTER TABLE auth.%I ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('ALTER TABLE auth.%I FORCE ROW LEVEL SECURITY',tbl);
  EXECUTE format('REVOKE ALL ON auth.%I FROM clinks_app,clinks_sync',tbl);
  EXECUTE format('GRANT SELECT,INSERT ON auth.%I TO clinks_app',tbl);
  EXECUTE format('CREATE POLICY tenant_system ON auth.%I USING(tenant_id=current_tenant_id() AND current_user_id() IS NULL AND media_can(scope,''assign''))',tbl);
 END LOOP;
END $$;
GRANT UPDATE(through,revoked,revision,position_index,position_seconds) ON auth.media_plans TO clinks_app;

