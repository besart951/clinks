DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE name='0043_party_role_model.sql')
 OR EXISTS (SELECT 1 FROM pg_publication_tables WHERE schemaname='auth')
 OR NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='powersync' AND tablename='parties')
 OR NOT (SELECT relforcerowsecurity FROM pg_class WHERE oid='parties'::regclass)
 OR EXISTS (
    SELECT FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) AS required(privilege)
    WHERE NOT has_table_privilege('clinks_api','parties', required.privilege)
 )
 THEN RAISE EXCEPTION 'restored schema, publication or application privileges are incomplete'; END IF;
END $$;
SELECT count(*) AS tenants FROM tenants;
SELECT count(*) AS credentials FROM auth.credentials;
SET ROLE clinks_api;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM parties) OR EXISTS (SELECT 1 FROM document_versions)
 THEN RAISE EXCEPTION 'unscoped API could read restored tenant records'; END IF;
END $$;
