-- Expiry can outlive a subscription or an enabled module. Only a tenant system
-- transaction may retire these temporary objects after staff permissions end.
CREATE FUNCTION media_upload_cleanup_due(job auth.media_uploads, checked_at timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 SELECT NOT job.original_removed AND (
   job.status='expired' OR (job.expires_at<=checked_at AND (
     job.status IN ('uploading','failed') OR (
       NOT public.media_can(job.scope,'edit') AND
       (job.status='queued' OR (job.status='processing' AND job.lease_until<=checked_at))
     )
   ))
 )
$$;
REVOKE ALL ON FUNCTION media_upload_cleanup_due(auth.media_uploads,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION media_upload_cleanup_due(auth.media_uploads,timestamptz) TO clinks_app;
CREATE POLICY media_upload_cleanup_read ON auth.media_uploads FOR SELECT USING (
 tenant_id=current_tenant_id() AND current_user_id() IS NULL AND
 (status='expired' OR media_upload_cleanup_due(media_uploads,now()))
);
CREATE POLICY media_upload_cleanup_write ON auth.media_uploads FOR UPDATE USING (
 tenant_id=current_tenant_id() AND current_user_id() IS NULL AND media_upload_cleanup_due(media_uploads,now())
) WITH CHECK (tenant_id=current_tenant_id() AND current_user_id() IS NULL AND status='expired' AND original_removed);
