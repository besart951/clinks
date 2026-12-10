-- Unhandled errors of the web app, as its devices report them: one row per error and app version with how often
-- and when it was seen, so the operator learns of a fault before a customer calls. No user, no tenant and no
-- request data; the API cuts message and stack to size. Read only by super administrators through the API.

CREATE TABLE auth.client_errors (
	id uuid PRIMARY KEY DEFAULT uuidv7(),
	-- SHA-256 of the message and the first stack frame: the same fault counts as one.
	fingerprint bytea NOT NULL,
	app_version text NOT NULL,
	message text NOT NULL,
	stack text NOT NULL DEFAULT '',
	path text NOT NULL DEFAULT '',
	user_agent text NOT NULL DEFAULT '',
	count integer NOT NULL DEFAULT 1,
	first_seen_at timestamptz NOT NULL,
	last_seen_at timestamptz NOT NULL,
	UNIQUE (fingerprint, app_version)
);
CREATE INDEX client_errors_last_seen ON auth.client_errors (last_seen_at DESC);
