-- Only fetch the conversations the signed-in person can currently see.
CREATE TABLE team_messages (
 id uuid PRIMARY KEY,
 tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
 author_id uuid NOT NULL REFERENCES users,
 recipient_id uuid REFERENCES users,
 appointment_id uuid REFERENCES appointments ON DELETE CASCADE,
 body text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 4000),
 seen uuid[] NOT NULL DEFAULT '{}',
 revision integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX team_history ON team_messages (tenant_id,created_at DESC);
ALTER TABLE team_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_messages FORCE ROW LEVEL SECURITY;
CREATE POLICY participants ON team_messages USING (
 tenant_id=current_tenant_id() AND
 EXISTS(SELECT 1 FROM memberships m WHERE m.tenant_id=team_messages.tenant_id AND m.user_id=current_user_id() AND m.status='active' AND NOT m.platform_access)
 AND (recipient_id IS NULL OR recipient_id=current_user_id() OR author_id=current_user_id())
 AND (appointment_id IS NULL OR EXISTS(
 SELECT 1 FROM appointments a WHERE a.tenant_id=team_messages.tenant_id AND a.id=team_messages.appointment_id AND a.kind='spitex'
 AND (plans_spitex() OR (a.published AND a.assignee_id=current_user_id() AND visits_client(a.tenant_id,a.party_id)))))
);
GRANT SELECT, INSERT, UPDATE (seen,revision,updated_at) ON team_messages TO clinks_app;
