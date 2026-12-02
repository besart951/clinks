-- Supply quota_bytes, warn_pct and critical_pct using psql -v. Output is suitable for a private CH metric collector.
WITH usage AS (
 SELECT tenant_id,
 coalesce(sum(size_bytes) FILTER (WHERE status<>'expired'),0)::bigint AS reserved_bytes,
 count(*) FILTER (WHERE status='failed' AND updated_at>=now()-interval '24 hours') AS failed_jobs,
 count(*) FILTER (WHERE status='processing' AND lease_until<now()) AS expired_leases
 FROM auth.media_uploads GROUP BY tenant_id
), levels AS (
 SELECT *,round(100.0*reserved_bytes/NULLIF(:'quota_bytes'::numeric,0),1) AS usage_pct FROM usage
) SELECT tenant_id,reserved_bytes,usage_pct,failed_jobs,expired_leases,
 CASE WHEN usage_pct>=:'critical_pct'::int THEN 'critical' WHEN usage_pct>=:'warn_pct'::int THEN 'warning' ELSE 'ok' END AS quota_level
 FROM levels ORDER BY usage_pct DESC,tenant_id;

