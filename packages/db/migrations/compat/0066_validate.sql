-- The canonical migration rebuilt offer_id from the immutable offer version.
-- A single difference aborts the whole transaction, including all DDL and
-- the history entry. Never discard or silently reassign an existing link.
DO $$
BEGIN
 IF EXISTS (SELECT FROM auth.media_orders WHERE offer_id IS DISTINCT FROM audit_offer_id) THEN
   RAISE EXCEPTION '0066: stored offer_id differs from the referenced media offer version';
 END IF;
END $$;
ALTER TABLE auth.media_orders DROP COLUMN audit_offer_id;
