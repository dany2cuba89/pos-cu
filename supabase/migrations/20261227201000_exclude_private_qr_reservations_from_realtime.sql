-- This table intentionally has no SELECT policy. Do not publish it to Realtime.
alter publication supabase_realtime drop table if exists public.qr_inventory_reservations;
