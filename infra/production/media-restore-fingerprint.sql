-- Run through the isolated restore drill. Output contains counts and digests only.
WITH evidence AS (
 SELECT 'publication' AS category,id::text AS key,concat_ws('|',scope,id,asset_id,source_version_id,details::text) AS content FROM media_version_publications
 UNION ALL SELECT 'media_block',id::text,concat_ws('|',tenant_id,scope,object_key,part,encode(sha256(bytes),'hex')) FROM auth.media_blocks
 UNION ALL SELECT 'media_copy',id::text,concat_ws('|',tenant_id,scope,status,completed,total) FROM auth.media_copies
 UNION ALL SELECT 'media_target',id::text,concat_ws('|',tenant_id,scope,storage) FROM auth.media_targets
 UNION ALL SELECT 'media_source',id::text,concat_ws('|',tenant_id,scope,provider,provider_ref) FROM auth.media_sources
 UNION ALL SELECT 'playlist',id::text,concat_ws('|',scope,id,playlist_id,details::text) FROM media_playlist_versions
 UNION ALL SELECT 'playlist_order',id::text,concat_ws('|',playlist_version_id,position,media_version_id,repetitions,pause_seconds) FROM media_playlist_entries
 UNION ALL SELECT 'assignment',id::text,concat_ws('|',tenant_id,scope,viewer_id,starts_on,through,revoked,instruction,position_index,position_seconds) FROM auth.media_plans
 UNION ALL SELECT 'grant',id::text,concat_ws('|',tenant_id,scope,viewer_id,source,source_id,media_version_id,playlist_version_id,starts_at,ends_at,revoked_at) FROM auth.media_grants
 UNION ALL SELECT 'order',id::text,concat_ws('|',tenant_id,scope,viewer_id,offer_version_id,seller,payment_account,session_ref,subscription_ref,status) FROM auth.media_orders
 UNION ALL SELECT 'settlement',id::text,concat_ws('|',tenant_id,scope,order_id,payment_ref,charge_ref,starts_at,ends_at,refunded) FROM auth.media_settlements
 UNION ALL SELECT 'booking_type',id::text,concat_ws('|',tenant_id,name,duration_minutes,online_bookable,archived) FROM booking_types
 UNION ALL SELECT 'booking_settings',id::text,concat_ws('|',tenant_id,enabled,slug,approval_mode) FROM booking_settings
 UNION ALL SELECT 'notice',id::text,concat_ws('|',tenant_id,media_scope,status) FROM mail_outbox WHERE media_scope IS NOT NULL
 UNION ALL SELECT 'settings',id::text,concat_ws('|',tenant_id,scope,internal_library,public_catalog,personal_assignments,sales) FROM media_library_settings
) SELECT category,count(*),md5(string_agg(md5(content),'' ORDER BY key)) FROM evidence GROUP BY category ORDER BY category;

