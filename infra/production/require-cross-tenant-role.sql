-- pg_dump and the operational probes must see every tenant, including FORCE ROW LEVEL SECURITY tables.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'Operational connection requires a role with BYPASSRLS or SUPERUSER';
  END IF;
END $$;
