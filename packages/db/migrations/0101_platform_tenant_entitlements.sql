-- Complimentary / partner tenant entitlements and super-administrator platform overview.
-- Existing tenants stay non-exempt (billing_exempt = false, billing_note = '').

ALTER TABLE tenants
	ADD COLUMN billing_exempt boolean NOT NULL DEFAULT false,
	ADD COLUMN billing_note text NOT NULL DEFAULT '';

-- Allow super administrators to read tenant metadata across workspaces without weakening RLS on tenant data tables.
CREATE POLICY tenant_platform_select ON tenants FOR SELECT
	USING (EXISTS (SELECT 1 FROM users WHERE id = current_user_id() AND global_role = 'super_administrator'));

-- Aggregate integer usage counts for super administrators only (no personal or clinical records).
CREATE FUNCTION public.platform_tenant_counts()
RETURNS TABLE(tenant_id uuid, members integer, contacts integer, invoices integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
	SELECT
		t.id,
		(SELECT count(*)::integer FROM public.memberships m WHERE m.tenant_id = t.id AND m.status = 'active'),
		(SELECT count(*)::integer FROM public.parties p WHERE p.tenant_id = t.id),
		(SELECT count(*)::integer FROM public.invoices i WHERE i.tenant_id = t.id)
	FROM public.tenants t
	WHERE EXISTS (
		SELECT 1 FROM public.users u
		WHERE u.id = public.current_user_id() AND u.global_role = 'super_administrator'
	);
$$;

REVOKE ALL ON FUNCTION public.platform_tenant_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.platform_tenant_counts() TO clinks_app;
