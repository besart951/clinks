-- Rate-limit counters shared by every API instance, in fixed windows. `key` is the SHA-256 of the limit's name and
-- its subject, so neither addresses nor e-mails are kept. Unlogged: counters need no crash safety, and an attempt
-- costs no WAL. Expired rows are pruned together with the expired tokens.

CREATE UNLOGGED TABLE auth.rate_limits (
	key bytea PRIMARY KEY,
	count integer NOT NULL,
	reset_at timestamptz NOT NULL
);
CREATE INDEX rate_limits_reset_at ON auth.rate_limits (reset_at);
