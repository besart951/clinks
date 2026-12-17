-- Account devices are tied to a refresh family. The queue carries no workspace data.
CREATE TABLE auth.push_devices (
 family_id uuid PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 sealed_token text NOT NULL,
 token_hash bytea NOT NULL UNIQUE,
 locale text NOT NULL CHECK(locale IN ('de-CH','en-US')),
 login boolean NOT NULL,
 activity boolean NOT NULL
);
CREATE INDEX push_user ON auth.push_devices(user_id);
CREATE TABLE auth.push_queue (
 id uuid PRIMARY KEY DEFAULT uuidv7(),
 family_id uuid NOT NULL REFERENCES auth.push_devices ON DELETE CASCADE,
 request_id uuid REFERENCES auth.phone_requests ON DELETE CASCADE,
 expires_at timestamptz NOT NULL,
 next_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_due ON auth.push_queue(next_at);
GRANT SELECT,INSERT,UPDATE,DELETE ON auth.push_devices,auth.push_queue TO clinks_app;

CREATE FUNCTION auth.queue_login() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO auth.push_queue(family_id,request_id,expires_at)
 SELECT d.family_id,NEW.id,NEW.expires_at
 FROM auth.push_devices d JOIN auth.phone_devices p USING(family_id,user_id)
 WHERE d.user_id=NEW.user_id AND p.revoked_at IS NULL AND d.login;
 RETURN NEW;
END $$;
CREATE TRIGGER push_login AFTER INSERT ON auth.phone_requests
 FOR EACH ROW EXECUTE FUNCTION auth.queue_login();

-- Run in the writer's tenant scope. Do not broadcast clinical handovers to a team.
CREATE FUNCTION auth.queue_activity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE recipient uuid; sender uuid;
BEGIN
 IF TG_TABLE_NAME='notifications' THEN
  IF NEW.is_read THEN RETURN NEW; END IF;
  recipient:=NEW.user_id;
 ELSE
  IF NEW.appointment_id IS NOT NULL THEN RETURN NEW; END IF;
  recipient:=NEW.recipient_id;
  sender:=NEW.author_id;
 END IF;
 INSERT INTO auth.push_queue(family_id,expires_at)
 SELECT d.family_id,now()+interval '10 minutes'
 FROM auth.push_devices d
 WHERE d.activity AND (recipient IS NULL OR d.user_id=recipient) AND d.user_id IS DISTINCT FROM sender
 AND EXISTS (SELECT 1 FROM memberships m WHERE m.tenant_id=NEW.tenant_id AND m.user_id=d.user_id
             AND m.status='active' AND NOT m.platform_access)
 AND EXISTS (SELECT 1 FROM auth.refresh_tokens r WHERE r.family_id=d.family_id AND r.user_id=d.user_id
             AND r.tenant_id=NEW.tenant_id AND r.revoked_at IS NULL AND r.replaced_at IS NULL AND r.expires_at>now());
 RETURN NEW;
END $$;
CREATE TRIGGER push_activity AFTER INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION auth.queue_activity();
CREATE TRIGGER push_message AFTER INSERT ON team_messages FOR EACH ROW EXECUTE FUNCTION auth.queue_activity();
