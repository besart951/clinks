-- Physiotherapy billed by tariff (generalInvoice 5.0, Rückforderungsbeleg): the practice's tariff catalog with its
-- point values per canton, GLN and ZSR of the practice and of each therapist, and the case data of an invoice.

CREATE TABLE physio_tariff_settings (
	id uuid PRIMARY KEY,
	tenant_id uuid NOT NULL UNIQUE REFERENCES tenants ON DELETE CASCADE,
	canton text CHECK (canton IN ('AG','AI','AR','BE','BL','BS','FR','GE','GL','GR','JU','LU','NE','NW','OW','SG','SH','SO','SZ','TG','TI','UR','VD','VS','ZG','ZH')),
	gln text NOT NULL DEFAULT '',
	zsr text NOT NULL DEFAULT '',
	-- [{ canton, value (thousandths of a franc), validFrom }]
	point_values jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(point_values) = 'array'),
	revision integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE physio_tariff_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE physio_tariff_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON physio_tariff_settings
	USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON physio_tariff_settings TO clinks_app;

-- GLN and ZSR of a therapist, who is the provider on the invoice lines.
ALTER TABLE employee_facets ADD COLUMN gln text NOT NULL DEFAULT '', ADD COLUMN zsr text NOT NULL DEFAULT '';

-- { law, reason, prescriptionId, referrerGln, diagnosis, billingMode } on invoices billed by the physio tariff.
ALTER TABLE invoices ADD COLUMN physio_case jsonb CHECK (physio_case IS NULL OR jsonb_typeof(physio_case) = 'object');

ALTER PUBLICATION powersync ADD TABLE physio_tariff_settings;
