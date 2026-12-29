-- Multi-currency product pricing with CUP as the accounting currency.
-- Existing products, sales and payments remain CUP and are not rewritten.
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS price_currency text NOT NULL DEFAULT 'CUP';
ALTER TABLE public.products
  ADD CONSTRAINT products_price_currency_check
  CHECK (price_currency IN ('CUP','USD','EUR','CAD','MXN','ZELLE','CLA'))
  NOT VALID;
ALTER TABLE public.products VALIDATE CONSTRAINT products_price_currency_check;

ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'CUP',
  ADD COLUMN IF NOT EXISTS exchange_rate numeric(20,8) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS exchange_rate_source text,
  ADD COLUMN IF NOT EXISTS exchange_rate_date date;

ALTER TABLE public.sale_items
  ADD COLUMN IF NOT EXISTS price_currency text NOT NULL DEFAULT 'CUP',
  ADD COLUMN IF NOT EXISTS original_unit_price numeric(20,6),
  ADD COLUMN IF NOT EXISTS exchange_rate numeric(20,8) NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS public.exchange_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  base_currency text NOT NULL DEFAULT 'CUP',
  quote_currency text NOT NULL,
  rate numeric(20,8) NOT NULL CHECK (rate > 0),
  source text NOT NULL,
  source_date date NOT NULL,
  source_time text,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (base_currency, quote_currency, source, source_date, source_time)
);
ALTER TABLE public.exchange_rates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.exchange_rates FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.exchange_rates TO authenticated;
CREATE POLICY "Authenticated users can read exchange rates"
  ON public.exchange_rates FOR SELECT TO authenticated USING (true);
GRANT ALL ON public.exchange_rates TO service_role;

CREATE INDEX IF NOT EXISTS exchange_rates_latest_idx
  ON public.exchange_rates (quote_currency, fetched_at DESC);

COMMENT ON COLUMN public.products.price_currency IS
  'Currency in which the product selling price is defined. Legacy products default to CUP.';
COMMENT ON COLUMN public.sales.exchange_rate IS
  'CUP per unit of sale currency, snapshotted at checkout. Existing sales default to 1 CUP.';
COMMENT ON COLUMN public.sale_items.original_unit_price IS
  'Unit price in the product price_currency before conversion to the tenant accounting currency.';
COMMENT ON TABLE public.exchange_rates IS
  'Reference exchange rates fetched from elTOQUE. Rates are CUP per unit of foreign currency and are not official bank rates.';
