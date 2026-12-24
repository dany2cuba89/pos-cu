ALTER TABLE public.units
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'Unidades';

COMMENT ON COLUMN public.units.category IS 'Categoría de medida: masa, volumen, longitud, unidad, etc.';
