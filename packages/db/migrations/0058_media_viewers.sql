-- API-only audience identities. Personal links, control of an email address and workspace memberships each have a distinct purpose.
CREATE TABLE auth.media_viewers (
 id uuid PRIMARY KEY DEFAULT uuidv7(), tenant_id uuid NOT NULL, scope text NOT NULL,
 email text, user_id uuid, party_id uuid, verified_at timestamptz,
 revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (tenant_id,scope) REFERENCES media_libraries(tenant_id,scope) ON DELETE CASCADE,
 FOREIGN KEY (tenant_id,party_id) REFERENCES parties(tenant_id,id) ON DELETE RESTRICT,
 FOREIGN KEY (tenant_id,user_id) REFERENCES memberships(tenant_id,user_id) ON DELETE CASCADE,
 CHECK ((scope='physio' AND email IS NOT NULL AND email=lower(trim(email)) AND user_id IS NULL)
     OR (scope='spitex' AND user_id IS NOT NULL AND email IS NULL AND party_id IS NULL)),
 UNIQUE(tenant_id,scope,id), UNIQUE(tenant_id,scope,email), UNIQUE(tenant_id,scope,user_id), UNIQUE(tenant_id,scope,party_id)
);

CREATE TABLE auth.media_viewer_tickets (
 id uuid PRIMARY KEY DEFAULT uuidv7(), tenant_id uuid NOT NULL, scope text NOT NULL DEFAULT 'physio' CHECK(scope='physio'),
 email text NOT NULL, party_id uuid, purpose text NOT NULL CHECK(purpose IN ('invite','code')),
 parent_id uuid, digest bytea NOT NULL CHECK(octet_length(digest)=32), attempts integer NOT NULL DEFAULT 0,
 expires_at timestamptz NOT NULL, used_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (purpose <> 'invite' OR (party_id IS NOT NULL AND parent_id IS NULL)),
 FOREIGN KEY(tenant_id,scope) REFERENCES media_libraries(tenant_id,scope) ON DELETE CASCADE,
 FOREIGN KEY(tenant_id,party_id) REFERENCES parties(tenant_id,id) ON DELETE CASCADE,
 UNIQUE(tenant_id,scope,id), FOREIGN KEY(tenant_id,scope,parent_id) REFERENCES auth.media_viewer_tickets(tenant_id,scope,id) ON DELETE CASCADE,
 UNIQUE(digest)
);
CREATE INDEX media_viewer_tickets_expiry ON auth.media_viewer_tickets(expires_at);
CREATE INDEX media_viewer_tickets_recipient ON auth.media_viewer_tickets(tenant_id,email);

CREATE TABLE auth.media_viewer_sessions (
 id uuid PRIMARY KEY DEFAULT uuidv7(),tenant_id uuid NOT NULL,scope text NOT NULL,viewer_id uuid NOT NULL,
 digest bytea NOT NULL UNIQUE CHECK(octet_length(digest)=32), expires_at timestamptz NOT NULL,
 account_family_id uuid, account_user_id uuid REFERENCES users(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(), CHECK ((account_family_id IS NULL)=(account_user_id IS NULL)),
 CHECK(scope <> 'spitex' OR account_family_id IS NOT NULL),
 FOREIGN KEY(tenant_id,scope,viewer_id) REFERENCES auth.media_viewers(tenant_id,scope,id) ON DELETE CASCADE
);
CREATE INDEX media_viewer_sessions_expiry ON auth.media_viewer_sessions(expires_at);

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['media_viewers','media_viewer_tickets','media_viewer_sessions'] LOOP
  EXECUTE format('ALTER TABLE auth.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE auth.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY tenant_system ON auth.%I USING(tenant_id=current_tenant_id() AND current_user_id() IS NULL)',t);
  EXECUTE format('REVOKE ALL ON auth.%I FROM clinks_sync,clinks_app',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON auth.%I TO clinks_app',t);
 END LOOP;
END $$;
