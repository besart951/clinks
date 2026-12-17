-- Device credentials and sign-in requests are account-scoped and never published.
CREATE TABLE auth.phone_links (
 id uuid PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 token_hash bytea NOT NULL UNIQUE,
 expires_at timestamptz NOT NULL
);
CREATE TABLE auth.phone_devices (
 id uuid PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 family_id uuid NOT NULL,
 public_key text NOT NULL UNIQUE,
 label text NOT NULL,
 revoked_at timestamptz
);
CREATE UNIQUE INDEX phone_device_family ON auth.phone_devices(family_id) WHERE revoked_at IS NULL;
CREATE INDEX phone_device_user ON auth.phone_devices(user_id);
CREATE TABLE auth.phone_requests (
 id uuid PRIMARY KEY REFERENCES auth.one_time_tokens ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 nonce text NOT NULL UNIQUE,
 number_hash bytea NOT NULL,
 browser_hash bytea NOT NULL,
 label text NOT NULL,
 attempts integer NOT NULL CHECK (attempts BETWEEN 0 AND 3),
 state text NOT NULL CHECK (state IN ('pending','approved','denied')),
 expires_at timestamptz NOT NULL
);
CREATE INDEX phone_request_user ON auth.phone_requests(user_id,expires_at);
GRANT SELECT,INSERT,UPDATE,DELETE ON auth.phone_links,auth.phone_devices,auth.phone_requests TO clinks_app;
