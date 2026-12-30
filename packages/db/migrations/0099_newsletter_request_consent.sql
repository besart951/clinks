-- New requests carry the wording accepted at sign-up. A later edit cannot
-- reconstruct what an earlier subscriber saw, so leave old requests nullable.
ALTER TABLE newsletter_requests ADD COLUMN consent_text text;
