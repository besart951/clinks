-- Account-wide workspace discovery follows active memberships. Administrators still see
-- their tenant's directory, including the membership history of former employees.
ALTER POLICY tenant_visible ON tenants USING (
	id = current_tenant_id()
	OR id IN (SELECT tenant_id FROM memberships WHERE user_id = current_user_id() AND status = 'active')
);
ALTER POLICY role_visible ON roles USING (
	tenant_id = current_tenant_id()
	OR id IN (SELECT role_id FROM memberships WHERE user_id = current_user_id() AND status = 'active')
);
