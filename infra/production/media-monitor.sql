-- Private CH monitor: no recipients, object names, error text or token paths.
WITH usage AS (
 SELECT tenant_id,
 coalesce(sum(size_bytes) FILTER (WHERE status<>'expired'),0)::bigint AS reserved_bytes,
 count(*) FILTER (WHERE status='failed' AND updated_at>=now()-interval '24 hours') AS failed_jobs,
 count(*) FILTER (WHERE status='processing' AND lease_until<now()) AS expired_leases
 FROM auth.media_uploads GROUP BY tenant_id
), copies AS (
 SELECT tenant_id, count(*) FILTER(WHERE status='failed') AS copy_failures,
 count(*) FILTER(WHERE status='running' AND lease_until<now()) AS stale_copies
 FROM auth.media_copies GROUP BY tenant_id
), blocks AS (
 SELECT tenant_id, sum(octet_length(bytes)) AS stored_bytes FROM auth.media_blocks GROUP BY tenant_id
), delivery AS (
 SELECT tenant_id, count(*) AS notices,
 count(*) FILTER (WHERE status IN ('failed','bounced')) AS failed_notices,
 count(*) FILTER (WHERE status='suppressed') AS suppressed_notices
 FROM mail_outbox WHERE media_scope IS NOT NULL AND created_at >= now()-interval '24 hours' GROUP BY tenant_id
), metrics AS (
 SELECT tenant_id, coalesce(reserved_bytes,0) AS reserved_bytes,
 coalesce(stored_bytes,0) AS stored_bytes,coalesce(failed_jobs,0)+coalesce(copy_failures,0) AS failed_jobs,coalesce(expired_leases,0)+coalesce(stale_copies,0) AS expired_leases,
 coalesce(notices,0) AS notices,coalesce(failed_notices,0) AS failed_notices,coalesce(suppressed_notices,0) AS suppressed_notices,
 100.0*coalesce(reserved_bytes,0)/:'quota_bytes'::numeric AS usage_pct
 FROM usage FULL JOIN copies USING (tenant_id) FULL JOIN blocks USING (tenant_id) FULL JOIN delivery USING (tenant_id)
)
SELECT tenant_id,reserved_bytes,round(usage_pct,1),failed_jobs,expired_leases,notices,failed_notices,suppressed_notices,
 CASE WHEN usage_pct>=:'critical_pct'::int THEN 'critical' WHEN usage_pct>=:'warn_pct'::int THEN 'warning' ELSE 'ok' END,stored_bytes
FROM metrics ORDER BY usage_pct DESC,tenant_id;

