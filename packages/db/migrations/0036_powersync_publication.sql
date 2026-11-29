-- Stream eligibility comes from sync_access. Directory streams still use memberships and users.
ALTER PUBLICATION powersync DROP TABLE tenants, roles;
