-- A scanned link is not a factor until the phone confirms it has saved its key.
ALTER TABLE auth.phone_links
 ADD COLUMN pending_family uuid,
 ADD COLUMN pending_key text,
 ADD COLUMN pending_label text,
 ADD COLUMN code_hashes text[];
