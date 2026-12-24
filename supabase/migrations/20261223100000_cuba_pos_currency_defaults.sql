-- Configure Cuba-oriented defaults for new POS tenants.
-- Existing tenant-specific currency and product tax settings are intentionally preserved.
ALTER TABLE public.tenants
  ALTER COLUMN currency SET DEFAULT 'CUP',
  ALTER COLUMN tax_rate SET DEFAULT 0;

COMMENT ON COLUMN public.tenants.currency IS
  'ISO 4217 currency code used by the POS. New tenants default to CUP for Cuba.';
COMMENT ON COLUMN public.tenants.tax_rate IS
  'Legacy tenant-level default retained for compatibility; POS product tax settings remain independent.';
