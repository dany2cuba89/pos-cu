-- The active_channels default includes QR; add the enum value in its own migration.
ALTER TYPE public.sales_channel ADD VALUE IF NOT EXISTS 'qr';
