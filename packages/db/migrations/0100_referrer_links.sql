ALTER TABLE party_links DROP CONSTRAINT party_links_kind_check;
ALTER TABLE party_links ADD CONSTRAINT party_links_kind_check
  CHECK (kind IN ('relative', 'emergency', 'gp', 'referrer', 'insurer', 'payer', 'guardian'));
