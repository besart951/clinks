DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE name='0043_party_role_model.sql')
 OR NOT EXISTS (SELECT 1 FROM schema_migrations WHERE name='0048_newsletter_consent_email.sql')
 OR NOT EXISTS (SELECT FROM information_schema.columns WHERE table_schema='public' AND table_name='newsletter_consents' AND column_name='email' AND is_nullable='NO')
 OR NOT EXISTS (SELECT FROM information_schema.columns WHERE table_schema='public' AND table_name='parties' AND column_name='newsletter_email')
 OR has_table_privilege('clinks_api','newsletter_consents','UPDATE, DELETE')
 OR NOT has_table_privilege('clinks_api','newsletter_consents','INSERT')
 OR NOT has_table_privilege('clinks_api','newsletter_consents','SELECT')
 OR EXISTS (SELECT 1 FROM pg_publication_tables WHERE schemaname='auth')
 OR EXISTS (
    SELECT FROM unnest(ARRAY[
      'parties','party_people','party_organizations','party_employments','party_contact_points','party_addresses',
      'party_roles','party_links','client_facets','patient_facets','employee_facets','finance_facets','referrer_facets'
    ]) AS party(name)
    WHERE NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='powersync' AND tablename=party.name)
      OR NOT (SELECT relforcerowsecurity FROM pg_class WHERE oid=party.name::regclass)
      OR EXISTS (
        SELECT FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) AS required(privilege)
        WHERE NOT has_table_privilege('clinks_api', party.name, required.privilege)
      )
 )
 THEN RAISE EXCEPTION 'restored schema, publication or application privileges are incomplete'; END IF;
END $$;
SELECT count(*) AS tenants FROM tenants;
SELECT count(*) AS credentials FROM auth.credentials;
SET ROLE clinks_api;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM parties) OR EXISTS (SELECT 1 FROM party_roles) OR EXISTS (SELECT 1 FROM client_facets)
 OR EXISTS (SELECT 1 FROM patient_facets) OR EXISTS (SELECT 1 FROM document_versions)
 THEN RAISE EXCEPTION 'unscoped API could read restored tenant records'; END IF;
END $$;
