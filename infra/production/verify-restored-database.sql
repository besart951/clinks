DO $$
BEGIN
 IF EXISTS (SELECT unnest(ARRAY['0043_party_role_model.sql','0044_physio_contracts.sql',
       '0045_physio_contract_requests.sql','0046_physio_signature_receipts.sql','0047_party_integrity_hardening.sql',
       '0048_newsletter_consent_email.sql','0049_online_booking.sql','0052_booking_workflow.sql','0050_universal_contracts.sql','0051_contract_delivery.sql','0053_spitex_reserves.sql','0054_media_core.sql','0077_media_storage.sql'])
       EXCEPT SELECT name FROM schema_migrations)
 OR EXISTS (SELECT 1 FROM unnest(ARRAY['spitex_visit_reserves','spitex_reserve_candidates','contracts','contract_templates','contract_template_versions','contract_signers','contract_audit_events','auth.contract_requests','auth.user_saved_signatures','auth.contract_otp_challenges','auth.contract_mail','auth.booking_recipients','auth.booking_holds','auth.booking_slot_reservations']) t(name)
    WHERE NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid=t.name::regclass)
       OR NOT has_table_privilege('clinks_api',name,'SELECT') OR NOT has_table_privilege('clinks_api', name,'INSERT')
       OR EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='powersync' AND tablename=split_part(t.name,'.',-1)))
 OR EXISTS (SELECT FROM unnest(ARRAY['media_libraries','media_assets','media_versions','auth.media_sources']) AS media(name)
    WHERE NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid=name::regclass)
       OR has_table_privilege('clinks_api',name,'UPDATE,DELETE')
       OR has_table_privilege('clinks_sync',name,'SELECT')
       OR EXISTS (SELECT FROM pg_publication_tables WHERE pubname='powersync' AND tablename=split_part(name,'.',-1)))
 OR NOT EXISTS (SELECT FROM schema_migrations WHERE name='0060_personal_media_plans.sql')
 OR NOT EXISTS (SELECT FROM schema_migrations WHERE name='0058_media_viewers.sql')
 OR EXISTS (SELECT FROM unnest(ARRAY['auth.media_targets','auth.media_blocks','auth.media_copies','auth.media_viewers','auth.media_viewer_tickets','auth.media_viewer_sessions','auth.media_plans','auth.media_plan_items','auth.media_plan_operations']) AS viewers(name)
    WHERE NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid=name::regclass)
       OR has_table_privilege('clinks_sync',name,'SELECT'))
 OR has_table_privilege('clinks_api','contracts','DELETE')
 OR has_table_privilege('clinks_api','auth.contract_requests','UPDATE, DELETE')
 OR NOT has_table_privilege('clinks_api','contracts','UPDATE')
 OR NOT has_table_privilege('clinks_api','contract_templates','UPDATE')
 OR NOT has_table_privilege('clinks_api','contract_templates','DELETE')
 OR NOT EXISTS (SELECT FROM information_schema.columns WHERE table_schema='public' AND table_name='newsletter_consents' AND column_name='email' AND is_nullable='NO')
 OR NOT EXISTS (SELECT FROM information_schema.columns WHERE table_schema='public' AND table_name='parties' AND column_name='newsletter_email')
 OR has_table_privilege('clinks_api','newsletter_consents','UPDATE, DELETE')
 OR NOT has_table_privilege('clinks_api','newsletter_consents','INSERT')
 OR NOT has_table_privilege('clinks_api','newsletter_consents','SELECT')
 OR EXISTS (SELECT 1 FROM pg_publication_tables WHERE schemaname='auth')
 OR EXISTS (
    SELECT FROM unnest(ARRAY[
      'booking_settings','booking_types','booking_type_assignees','availability_rules','availability_overrides',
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
 OR EXISTS (SELECT 1 FROM contracts) OR EXISTS (SELECT 1 FROM contract_templates)
 OR EXISTS (SELECT 1 FROM auth.booking_recipients) OR EXISTS (SELECT 1 FROM auth.booking_holds)
 OR EXISTS (SELECT 1 FROM auth.contract_requests) OR EXISTS (SELECT 1 FROM auth.contract_mail)
 OR EXISTS (SELECT FROM auth.media_plans) OR EXISTS (SELECT FROM auth.media_viewers) OR EXISTS (SELECT FROM auth.media_viewer_sessions) OR EXISTS (SELECT FROM auth.media_viewer_tickets)
 THEN RAISE EXCEPTION 'unscoped API could read restored tenant records'; END IF;
END $$;
