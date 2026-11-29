-- Enforce append-only history on newsletter consent audit trail for the runtime role.
REVOKE DELETE ON newsletter_consents FROM clinks_app;
