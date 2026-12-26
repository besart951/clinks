-- One resumable workout per viewer, access path and programme.
CREATE TABLE auth.media_trainings (
 id uuid PRIMARY KEY DEFAULT uuidv7(), tenant_id uuid NOT NULL, scope text NOT NULL CHECK(scope='physio'),
 viewer_id uuid NOT NULL, kind text NOT NULL CHECK(kind IN ('personal','subscription')),
 program_id uuid NOT NULL, snapshot jsonb NOT NULL,
 position_index int NOT NULL DEFAULT 0 CHECK(position_index>=0),
 position_seconds double precision NOT NULL DEFAULT 0 CHECK(position_seconds BETWEEN 0 AND 86400),
 revision int NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant_id,scope,viewer_id) REFERENCES auth.media_viewers(tenant_id,scope,id) ON DELETE CASCADE,
 UNIQUE(tenant_id,scope,viewer_id,kind,program_id)
);
ALTER TABLE auth.media_trainings ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth.media_trainings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON auth.media_trainings FROM clinks_app,clinks_sync;
GRANT SELECT,INSERT,UPDATE,DELETE ON auth.media_trainings TO clinks_app;
CREATE POLICY tenant_system ON auth.media_trainings USING(tenant_id=current_tenant_id() AND current_user_id() IS NULL AND media_can(scope,'assign'));
