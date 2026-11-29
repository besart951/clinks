-- Allow server-generated CAMT bank file archives up to 5 MB while client uploads stay bounded to 1 MB.
ALTER TABLE document_versions DROP CONSTRAINT document_versions_size_check;
ALTER TABLE document_versions ADD CONSTRAINT document_versions_size_check CHECK (size BETWEEN 0 AND 6000000);
